"""foto_de_fuente.py — Elige, por código, las fotos de un PDF para los huecos de imagen de la plantilla.

Une las piezas de `fuentes/`: saca las imágenes del PDF y, para cada hueco, recorta de cada imagen la zona más grande
SIN texto con la proporción de ese hueco. Reparte las fotos sin repetir: los huecos más grandes eligen primero y cada
imagen se usa una sola vez; con menos imágenes que huecos, algunos huecos quedan vacíos. Sin modelos y sin red.
En una página escaneada (la imagen ES la página) el texto de la imagen se localiza con OCR y el recorte lo evita;
en una foto embebida de un PDF normal no hay texto encima, así que se recorta el centro.
Si la imagen tiene una cara, el recorte tiene que abarcar la cabeza entera; si en un hueco no cabe (por ejemplo, uno muy
ancho), esa foto no va ahí y queda para otro.

F2 · El recorte busca abarcar el TEMA (las zonas con detalle, ver `mapa_de_detalle`): un recorte que deja afuera mucho
tema (un edificio alto en una tira ancha) no se usa. Un adorno o fondo desenfocado no cuenta como foto, y una foto
nunca se agranda por encima de su tamaño real.
F3 · Un hueco puede tener otras DISPOSICIONES de diseño (otra proporción de foto con menos texto, ya diseñadas en la ficha): se
elige la que mejor muestra el tema, con un pequeño castigo para las que quitan texto (la de la plantilla gana si alcanza).

No decide la licencia ni emite eventos: eso es del orquestador.
"""
from __future__ import annotations

import asyncio
import dataclasses
import logging
from dataclasses import dataclass
from pathlib import Path
from collections.abc import Callable
from typing import Any

from app import config
from app.fuentes.cargador_fuente import FuenteCargada
from app.fuentes.detectar_caras import Caja, caja_de_cabeza, detectar_caras
from app.fuentes.extraer_imagenes import ImagenExtraida, extraer_imagenes
from app.fuentes.lecturas_ocr import LecturasOCR, lecturas_de
from app.fuentes.ocr_pdf import Motor, leer_paginas
from app.fuentes.recortar_foto import (
    enfocar_en_area, es_textura, mapa_de_detalle, mejor_recorte, recortar_imagen, tiene_banda_vacia, tiene_contenido,
    tiene_detalle,
)


log = logging.getLogger(__name__)

Detector = Callable[[bytes], list[Caja]]

COBERTURA_MIN = 0.40  # F2: fracción mínima del tema que tiene que entrar en el recorte
# F5b (2026-12-07): en una TIRA (hueco más de 3 veces más ancho que alto) se exige más tema: con el 43 % de una vista
# aérea en 920×300 (run_c1eea251, slide 5) no se entendía qué mostraba. Sin foto queda mejor que una tira muda.
TIRA_PROPORCION = 3.0
COBERTURA_MIN_TIRA = 0.50
# F2: cuánto se puede agrandar una foto para llenar el hueco. Era 1,02; F5b lo sube a 1,08: en el CTRL un recorte que
# esquiva el texto queda de 864 px para un hueco de 920 (×1,065) y se descartaba una foto buena (página 6, slide 3).
# Un 8 % no se nota a la vista; más, sí se ve blando.
ESCALA_MAX = 1.08


def _cabezas(imagen: ImagenExtraida, detector: Detector) -> Caja | None:
    """La caja que abarca las cabezas de todas las caras de la imagen, o None si no hay (o si el detector falla)."""
    try:
        caras = detector(imagen.datos)
    except Exception as exc:  # sin detector las fotos siguen saliendo, solo que sin cuidar las cabezas
        log.warning("No se pudieron buscar caras en la página %s (%s): %s", imagen.pagina, type(exc).__name__, exc)
        return None
    if not caras:
        return None
    cajas = [caja_de_cabeza(c) for c in caras]
    return (min(c[0] for c in cajas), min(c[1] for c in cajas), max(c[2] for c in cajas), max(c[3] for c in cajas))


@dataclass(frozen=True)
class Disposicion:
    """F3 · Otra disposición del slide ya diseñada en la ficha: el hueco con otra proporción (y el texto acomodado)."""

    id: str
    ancho: int
    alto: int
    castigo: float  # cuánto «cuesta» elegirla frente a la de la plantilla (resta a la cobertura del tema)

    @property
    def proporcion(self) -> float:
        return self.ancho / self.alto


@dataclass(frozen=True)
class Hueco:
    slide: int
    campo: str  # sin llaves
    ancho: int
    alto: int
    visible: float = 1.0  # fracción lineal que el polígono del hueco deja ver (1.0 = rectángulo, sin recorte de forma)
    alternativas: tuple[Disposicion, ...] = ()  # F3: disposiciones alternativas; la de la plantilla es «base»

    @property
    def proporcion(self) -> float:
        return self.ancho / self.alto

    def disposiciones(self) -> tuple[Disposicion, ...]:
        """La de la plantilla primero (sin castigo) y después las alternativas."""
        return (Disposicion("base", self.ancho, self.alto, 0.0), *self.alternativas)


@dataclass(frozen=True)
class FotoPreparada:
    datos: bytes  # JPEG ya recortado, del ancho del hueco como mucho
    mime: str
    pagina: int  # página del PDF de donde salió
    texto_alternativo: str
    disposicion: str = "base"  # F3: disposición elegida para el slide
    cobertura: float = 1.0  # F2: cuánto del tema entró en el recorte


def huecos_de_ficha(ficha: dict) -> list[Hueco]:
    """Campos de imagen de la ficha que declaran su `hueco` (tamaño), en orden de slide. Sin hueco no reciben foto.

    El tamaño vive en la ficha de cada plantilla y un test lo compara con su SVG para que no se separen.
    """
    huecos = []
    for slide in ficha["slides"]:
        for campo in slide.get("campos", []):
            nombre = campo["nombre"].strip("{}")
            tamano = campo.get("hueco")
            if campo.get("tipo") == "imagen" and tamano:
                alternativas = tuple(
                    Disposicion(d["id"], d["hueco"]["ancho"], d["hueco"]["alto"], float(d.get("castigo", 0.1)))
                    for d in campo.get("disposiciones", [])
                )
                huecos.append(Hueco(
                    slide["numero"], nombre, tamano["ancho"], tamano["alto"], tamano.get("visible", 1.0), alternativas,
                ))
    return huecos


def _cajas_por_pagina(
    datos_pdf: bytes, candidatas: list[ImagenExtraida], motor_ocr: Motor | None, max_paginas: int,
    lecturas: LecturasOCR | None = None,
) -> dict[int, list]:
    """Cajas de texto (normalizadas) de las páginas escaneadas; solo se hace OCR si alguna imagen ocupa toda la página."""
    if not any(i.cubre_pagina for i in candidatas):
        return {}
    import pymupdf

    with pymupdf.open(stream=datos_pdf, filetype="pdf") as doc:
        doc.select(list(range(min(max_paginas, doc.page_count))))  # solo las páginas que se miran
        return {n: leida.cajas_normalizadas() for n, leida in enumerate(leer_paginas(doc, motor_ocr, lecturas), start=1)}


def bono_tema(pagina_foto: int, paginas_slide: set[int] | frozenset[int]) -> float:
    """F4 · Cuánto suma que la foto salga de la página del texto del slide (en un folleto la foto suele estar junto
    al texto que habla de ella). Misma página: BONO_TEMA; página vecina: BONO_TEMA_VECINA; si no, nada."""
    if not paginas_slide:
        return 0.0
    distancia = min(abs(pagina_foto - p) for p in paginas_slide)
    return BONO_TEMA if distancia == 0 else BONO_TEMA_VECINA if distancia == 1 else 0.0


def fotos_de_pdf(
    datos_pdf: bytes, huecos: list[Hueco], motor_ocr: Motor | None = None, max_paginas: int | None = None,
    detector: Detector = detectar_caras, paginas_por_slide: dict[int, set[int]] | None = None,
    lecturas: LecturasOCR | None = None,
) -> dict[str, FotoPreparada]:
    """Una foto distinta para cada hueco que se pueda llenar: {campo: foto}. Síncrona: usa CPU.

    `paginas_por_slide` (F4): de qué páginas sale el texto de cada slide; la foto de esa página suma `bono_tema`.
    `lecturas` (RV3m): lo que el OCR ya leyó de este PDF."""
    paginas_por_slide = paginas_por_slide or {}
    max_paginas = config.FOTOS_MAX_PAGINAS if max_paginas is None else max_paginas
    candidatas = [i for i in extraer_imagenes(datos_pdf) if i.pagina <= max_paginas]
    if not candidatas or not huecos:
        return {}
    cajas = _cajas_por_pagina(datos_pdf, candidatas, motor_ocr, max_paginas, lecturas)
    cabezas = {i.sha256: _cabezas(i, detector) for i in candidatas}  # una vez por imagen, no por cada hueco

    mapas = {i.sha256: mapa_de_detalle(i.datos) for i in candidatas}  # dónde está el tema de cada imagen
    texturas = {s: es_textura(m) for s, m in mapas.items()}  # detalle parejo: no hay tema que cortar

    # F5b: primero, para cada par (hueco, imagen), la mejor propuesta que de verdad sirve (ya recortada y comprobada).
    opciones: dict[tuple[int, str], tuple[float, int, FotoPreparada]] = {}  # (hueco, imagen) -> (nota, píxeles, foto)
    for n, hueco in enumerate(huecos):
        for imagen in candidatas:
            texto = cajas.get(imagen.pagina, []) if imagen.cubre_pagina else []
            cabeza = cabezas[imagen.sha256]
            propuestas = []  # (utilidad, píxeles de ancho del recorte, recorte, disposición)
            for disposicion in hueco.disposiciones():
                recorte = mejor_recorte(
                    imagen.ancho, imagen.alto, texto, disposicion.proporcion, obligatoria=cabeza,
                    detalle=mapas[imagen.sha256],
                )
                if recorte is None:
                    continue
                textura = texturas[imagen.sha256]
                minima = COBERTURA_MIN_TIRA if disposicion.proporcion > TIRA_PROPORCION else COBERTURA_MIN
                if not textura and recorte.cobertura < minima:
                    continue  # dejaría afuera demasiado tema (un edificio alto en una tira ancha)
                ancho_px = round(recorte.ancho * imagen.ancho)
                if ancho_px * ESCALA_MAX < disposicion.ancho:
                    continue  # habría que agrandarla demasiado: se vería borrosa
                # En una textura no hay tema que salvar: gana la disposición de la plantilla (más texto).
                tema = 1.0 if textura else recorte.cobertura
                propuestas.append((tema - disposicion.castigo, ancho_px, recorte, disposicion))
            # La que mejor muestra el tema gana; a igual nota, la de más resolución.
            for utilidad, ancho_px, recorte, disposicion in sorted(propuestas, key=lambda p: (-p[0], -p[1])):
                # Hueco en punta (rombo/hexágono): se acerca el sujeto al área visible, salvo si hay cara (ya va bien
                # encuadrada en el tercio superior y un zoom podría cortarla).
                if hueco.visible < 1.0 and cabeza is None:
                    recorte = enfocar_en_area(recorte, hueco.visible)
                jpeg = recortar_imagen(imagen.datos, recorte, disposicion.ancho)
                if not tiene_contenido(jpeg) or not tiene_detalle(jpeg) or tiene_banda_vacia(jpeg):
                    continue  # un fondo liso, un adorno, un desenfoque o media foto negra no es una foto
                cara = BONO_CARA_GANCHO if hueco.slide == 1 and cabeza is not None else 0.0
                nota = (utilidad + cara) * _peso(hueco)  # sin el tema: se suma al repartir (ver `_con_tema`)
                foto = FotoPreparada(
                    jpeg, "image/jpeg", imagen.pagina, f"Imagen de la página {imagen.pagina} de la fuente",
                    disposicion.id, round(recorte.cobertura, 3),
                )
                opciones[(n, imagen.sha256)] = (nota, ancho_px, foto)
                break
    # Después, la mejor COMBINACIÓN para todo el carrusel (antes elegía hueco por hueco y el cierre, más grande, se
    # llevaba la foto con cara que pedía el gancho: run_c1eea251). Son pocos huecos y pocas fotos: se prueban todas.
    imagenes = [i.sha256 for i in candidatas]
    asignacion = _mejor_asignacion(len(huecos), imagenes, _con_tema(opciones, huecos, paginas_por_slide))
    elegidas = FotosElegidas({huecos[n].campo: opciones[(n, sha)][2] for n, sha in asignacion.items()})
    elegidas.huecos, elegidas.imagenes, elegidas.opciones = list(huecos), imagenes, opciones
    return elegidas


class FotosElegidas(dict):
    """{campo: foto} como siempre, y además todas las opciones que se probaron: con ellas `reasignar_por_tema` puede
    volver a repartir las fotos después de redactar, sin recortar ni abrir el PDF otra vez."""

    huecos: list[Hueco]
    imagenes: list[str]
    opciones: dict[tuple[int, str], tuple[float, int, FotoPreparada]]


def repartir_en_escenas(fotos: Any, escenas: set[int], paginas_por_escena: dict[int, set[int]]) -> dict[int, FotoPreparada]:
    """RV3f · {escena: foto} para el Reel: las fotos se preparan antes de saber cuántas escenas hay; con el guion escrito
    se reparten solo entre las `escenas` libres, prefiriendo la foto de la página de su cita."""
    if not isinstance(fotos, FotosElegidas) or not fotos.opciones:
        return {}
    opciones = {(n, sha): op for (n, sha), op in fotos.opciones.items() if fotos.huecos[n].slide in escenas}
    asignacion = _mejor_asignacion(len(fotos.huecos), fotos.imagenes, _con_tema(opciones, fotos.huecos, paginas_por_escena))
    return {fotos.huecos[n].slide: opciones[(n, sha)][2] for n, sha in asignacion.items()}


def _con_tema(opciones: dict, huecos: list[Hueco], paginas_por_slide: dict[int, set[int]]) -> dict:
    """Las opciones con el bono de tema sumado (pesa igual que el resto de la nota del hueco)."""
    if not paginas_por_slide:
        return opciones
    return {
        (n, sha): (nota + bono_tema(foto.pagina, paginas_por_slide.get(huecos[n].slide, set())) * _peso(huecos[n]), px, foto)
        for (n, sha), (nota, px, foto) in opciones.items()
    }


def reasignar_por_tema(
    fotos: dict, paginas_por_slide: dict[int, set[int]], preferidas: dict[int, Any] | None = None,
    descartadas: Any = (),
) -> dict:
    """F4 · Vuelve a repartir las fotos ya preparadas según las páginas de las CITAS de cada slide (más precisas que
    los fragmentos del estratega, que en un folleto abarcan varias páginas: run_843635e2 puso en el slide 3, que cita
    las páginas 7 y 8, la foto de la página 1).

    No cambia el diseño ya decidido: cada hueco que tenía foto sigue con una foto de la MISMA disposición (el redactor
    ya escribió con esos límites) y uno sin foto sigue sin foto. Si no hay con qué mejorar, devuelve las mismas.
    `preferidas` (F4 tanda 2): {slide: imagen o [imágenes en orden]} del crítico visual; suman `BONO_CRITICO`
    por `FACTOR_PUESTO` (la primera más). La asignación de abajo reparte sin repetir.
    `descartadas`: imágenes que el crítico vio inservibles (un collage, un logo); no se colocan NUNCA. Si un hueco no
    tiene otra foto de su disposición, queda sin foto (texto centrado, `sin_foto`): el texto ya escrito entra, porque
    sin foto hay más espacio (run_ef2e259e: el slide 4 solo admitía el collage de la página 7 y quedó con él).
    """
    paginas_por_slide = {s: p for s, p in paginas_por_slide.items() if p}  # un slide sin citas no opina
    preferidas = {s: [p] if isinstance(p, str) else list(p) for s, p in (preferidas or {}).items()}
    descartadas = set(descartadas)
    if not isinstance(fotos, FotosElegidas) or not (paginas_por_slide or preferidas or descartadas) or not fotos:
        return fotos
    huecos = fotos.huecos
    elegida = {n: fotos.get(h.campo) for n, h in enumerate(huecos)}
    permitidas = {
        (n, sha): op for (n, sha), op in fotos.opciones.items()
        if elegida[n] is not None and op[2].disposicion == elegida[n].disposicion and sha not in descartadas
    }
    # Hay que llenar lo mismo que antes, salvo los huecos que solo admitían imágenes descartadas.
    obligatorios = {n for n, foto in elegida.items() if foto is not None and any(k[0] == n for k in permitidas)}
    con_tema = _con_tema(permitidas, huecos, paginas_por_slide)
    con_tema = {
        (n, sha): (nota + _peso(huecos[n]) * BONO_CRITICO * _factor_puesto(preferidas.get(huecos[n].slide, []), sha),
                   px, foto)
        for (n, sha), (nota, px, foto) in con_tema.items()
    }
    asignacion = _mejor_asignacion(len(huecos), fotos.imagenes, con_tema, obligatorios)
    if set(asignacion) != obligatorios:
        if not descartadas:
            return fotos  # no se pudo llenar lo mismo que antes: se queda como estaba
        asignacion = _mejor_asignacion(len(huecos), fotos.imagenes, con_tema)  # sin descartadas, lo mejor posible
    nuevas = FotosElegidas({huecos[n].campo: permitidas[(n, sha)][2] for n, sha in asignacion.items()})
    nuevas.huecos, nuevas.imagenes, nuevas.opciones = huecos, fotos.imagenes, fotos.opciones
    for n in sorted(n for n, foto in elegida.items() if foto is not None):
        if n not in asignacion:
            log.info("Fotos por tema: el slide %d queda sin foto (solo admitía imágenes que el crítico descartó)",
                     huecos[n].slide)
            continue
        antes, despues = elegida[n].pagina, nuevas[huecos[n].campo].pagina
        if antes != despues:
            log.info("Fotos por tema: el slide %d pasa de la foto de la página %d a la de la página %d (cita p. %s)",
                     huecos[n].slide, antes, despues, sorted(paginas_por_slide.get(huecos[n].slide, ())))
    return nuevas


# F5b: el gancho (slide 1) es lo que decide si se sigue mirando: pesa más, y una cara ahí suma.
PESO_GANCHO = 1.5
BONO_CARA_GANCHO = 0.2
# F4 (2026-12-08): el TEMA pesa más que el encuadre. Una foto de la página del slide gana aunque otra encuadre un poco
# mejor (la nota del encuadre va de ~0,5 a 1); la vecina suma poco, para desempatar.
BONO_TEMA = 0.5
BONO_TEMA_VECINA = 0.15
# F4 tanda 2: la foto que eligió el crítico visual (que la VIO) gana sobre la página y el encuadre.
BONO_CRITICO = 1.0
FACTOR_PUESTO = (1.0, 0.6, 0.3)  # la 1.ª del crítico suma todo el bono; la 2.ª y la 3.ª, menos


def _factor_puesto(orden: list[str], sha: str) -> float:
    """Cuánto del bono del crítico le toca a `sha` según su puesto en la lista del slide (0 si no está)."""
    if sha not in orden:
        return 0.0
    puesto = orden.index(sha)
    return FACTOR_PUESTO[puesto] if puesto < len(FACTOR_PUESTO) else 0.0


def _peso(hueco: Hueco) -> float:
    """Cuánto pesa llenar bien este hueco en la nota del carrusel."""
    return PESO_GANCHO if hueco.slide == 1 else 1.0


def _mejor_asignacion(
    n_huecos: int, imagenes: list[str], opciones: dict[tuple[int, str], tuple[float, int, FotoPreparada]],
    obligatorios: set[int] | frozenset[int] = frozenset(),
) -> dict[int, str]:
    """{hueco: imagen} con la mayor nota total, cada imagen a lo sumo una vez (un hueco puede quedar vacío).

    A igual nota gana más resolución y, después, el orden (primeras páginas, primeros huecos): es determinista.
    Búsqueda exhaustiva con poda: con 5 huecos y 6 fotos son unas 2.500 combinaciones.
    """
    mejor: tuple[tuple[float, int], dict[int, str]] = ((0.0, 0), {})

    def probar(n: int, usadas: frozenset[str], nota: float, pixeles: int, actual: dict[int, str]) -> None:
        nonlocal mejor
        if n == n_huecos:
            if (round(nota, 9), pixeles) > mejor[0]:
                mejor = ((round(nota, 9), pixeles), dict(actual))
            return
        for sha in imagenes:
            if sha in usadas or (n, sha) not in opciones:
                continue
            valor, px, _foto = opciones[(n, sha)]
            actual[n] = sha
            probar(n + 1, usadas | {sha}, nota + valor, pixeles + px, actual)
            del actual[n]
        if n not in obligatorios:
            probar(n + 1, usadas, nota, pixeles, actual)  # este hueco sin foto

    probar(0, frozenset(), 0.0, 0, {})
    return mejor[1]


async def preparar_fotos(
    fuente: FuenteCargada, huecos: list[Hueco], carpeta: Path | None = None, motor_ocr: Motor | None = None,
    paginas_por_slide: dict[int, set[int]] | None = None,
) -> dict[str, FotoPreparada]:
    """Fotos para los huecos a partir de la fuente del run; {} si la fuente no es un PDF o no hay fotos que sirvan.

    Relee el PDF de la carpeta de fuentes (la `FuenteCargada` solo guarda el texto) y trabaja en un hilo aparte.
    """
    if Path(fuente.referencia).suffix.lower() != ".pdf":
        return {}
    carpeta = Path(carpeta) if carpeta is not None else config.FUENTES_DIR
    ruta = carpeta / fuente.referencia
    if not ruta.is_file():
        return {}
    datos = ruta.read_bytes()
    return await asyncio.to_thread(
        fotos_de_pdf, datos, huecos, motor_ocr, paginas_por_slide=paginas_por_slide, lecturas=lecturas_de(carpeta, datos),
    )
