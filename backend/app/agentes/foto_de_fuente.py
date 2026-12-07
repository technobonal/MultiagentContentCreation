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

from app import config
from app.fuentes.cargador_fuente import FuenteCargada
from app.fuentes.detectar_caras import Caja, caja_de_cabeza, detectar_caras
from app.fuentes.extraer_imagenes import ImagenExtraida, extraer_imagenes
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


def _cajas_por_pagina(datos_pdf: bytes, candidatas: list[ImagenExtraida], motor_ocr: Motor | None, max_paginas: int) -> dict[int, list]:
    """Cajas de texto (normalizadas) de las páginas escaneadas; solo se hace OCR si alguna imagen ocupa toda la página."""
    if not any(i.cubre_pagina for i in candidatas):
        return {}
    import pymupdf

    with pymupdf.open(stream=datos_pdf, filetype="pdf") as doc:
        doc.select(list(range(min(max_paginas, doc.page_count))))  # solo las páginas que se miran
        return {n: leida.cajas_normalizadas() for n, leida in enumerate(leer_paginas(doc, motor_ocr), start=1)}


def fotos_de_pdf(
    datos_pdf: bytes, huecos: list[Hueco], motor_ocr: Motor | None = None, max_paginas: int | None = None,
    detector: Detector = detectar_caras,
) -> dict[str, FotoPreparada]:
    """Una foto distinta para cada hueco que se pueda llenar: {campo: foto}. Síncrona: usa CPU."""
    max_paginas = config.FOTOS_MAX_PAGINAS if max_paginas is None else max_paginas
    candidatas = [i for i in extraer_imagenes(datos_pdf) if i.pagina <= max_paginas]
    if not candidatas or not huecos:
        return {}
    cajas = _cajas_por_pagina(datos_pdf, candidatas, motor_ocr, max_paginas)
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
                nota = (utilidad + (BONO_CARA_GANCHO if hueco.slide == 1 and cabeza is not None else 0.0)) * _peso(hueco)
                foto = FotoPreparada(
                    jpeg, "image/jpeg", imagen.pagina, f"Imagen de la página {imagen.pagina} de la fuente",
                    disposicion.id, round(recorte.cobertura, 3),
                )
                opciones[(n, imagen.sha256)] = (nota, ancho_px, foto)
                break
    # Después, la mejor COMBINACIÓN para todo el carrusel (antes elegía hueco por hueco y el cierre, más grande, se
    # llevaba la foto con cara que pedía el gancho: run_c1eea251). Son pocos huecos y pocas fotos: se prueban todas.
    asignacion = _mejor_asignacion(len(huecos), [i.sha256 for i in candidatas], opciones)
    return {huecos[n].campo: opciones[(n, sha)][2] for n, sha in asignacion.items()}


# F5b: el gancho (slide 1) es lo que decide si se sigue mirando: pesa más, y una cara ahí suma.
PESO_GANCHO = 1.5
BONO_CARA_GANCHO = 0.2


def _peso(hueco: Hueco) -> float:
    """Cuánto pesa llenar bien este hueco en la nota del carrusel."""
    return PESO_GANCHO if hueco.slide == 1 else 1.0


def _mejor_asignacion(
    n_huecos: int, imagenes: list[str], opciones: dict[tuple[int, str], tuple[float, int, FotoPreparada]],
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
        probar(n + 1, usadas, nota, pixeles, actual)  # este hueco sin foto

    probar(0, frozenset(), 0.0, 0, {})
    return mejor[1]


async def preparar_fotos(
    fuente: FuenteCargada, huecos: list[Hueco], carpeta: Path | None = None, motor_ocr: Motor | None = None
) -> dict[str, FotoPreparada]:
    """Fotos para los huecos a partir de la fuente del run; {} si la fuente no es un PDF o no hay fotos que sirvan.

    Relee el PDF de la carpeta de fuentes (la `FuenteCargada` solo guarda el texto) y trabaja en un hilo aparte.
    """
    if Path(fuente.referencia).suffix.lower() != ".pdf":
        return {}
    ruta = (Path(carpeta) if carpeta is not None else config.FUENTES_DIR) / fuente.referencia
    if not ruta.is_file():
        return {}
    return await asyncio.to_thread(fotos_de_pdf, ruta.read_bytes(), huecos, motor_ocr)
