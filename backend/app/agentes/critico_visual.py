"""critico_visual.py — F4 tanda 2 · El crítico visual: mira las fotos de la fuente y elige cuál va con cada slide.

Hasta acá las fotos se repartían por código (encuadre y página de las citas, `foto_de_fuente`), sin saber qué
muestran. El crítico usa un modelo de Cloudflare que VE imágenes (el mismo cliente del asesor: solo modelos «@cf/»):

    1. describe cada foto candidata en una frase (una llamada por foto, en paralelo);
    2. con esas descripciones y el texto de cada slide, una llamada de texto elige la foto de cada slide.

Principio del proyecto: el modelo solo ELIGE entre las fotos que el código le ofrece para cada slide (las que caben en
su diseño ya decidido). El código valida la respuesta y aplica la elección con `reasignar_por_tema`; nunca escribe
texto del carrusel ni inventa imágenes. Cualquier falla deja el reparto por código: las fotos son opcionales.
"""
from __future__ import annotations

import asyncio
import base64
import logging
import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from app import config
from app.agentes.cliente_asesor import AsesorNoDisponible, ClienteAsesor
from app.agentes.comun import cargar_prompt
from app.agentes.foto_de_fuente import FotosElegidas
from app.agentes.memoria_vistas import MemoriaVistas
from app.almacen import crear_almacen

log = logging.getLogger(__name__)

DESCRIPCION_MAX = 200
MOTIVO_MAX = 160
PUESTOS_MAX = 3  # fotos que ordena el crítico por slide (la mejor primero)


@dataclass(frozen=True)
class FotoCandidata:
    id: str  # «f1», «f2»…: lo que ve el modelo (nunca el hash)
    sha: str
    pagina: int
    datos: bytes  # un recorte de esa foto (JPEG)


@dataclass(frozen=True)
class Critica:
    """Una foto que el crítico propone para un slide, con su puesto (1 = la mejor). El código reparte."""

    slide: int
    sha: str
    pagina: int
    descripcion: str
    motivo: str
    modelo: str
    puesto: int = 1


def _recortar(texto: Any, maximo: int) -> str:
    limpio = " ".join(str(texto or "").split())
    return limpio if len(limpio) <= maximo else limpio[: maximo - 1].rstrip() + "…"


def ofrecidas(fotos: FotosElegidas) -> tuple[list[FotoCandidata], dict[int, list[str]]]:
    """Las fotos candidatas (con id) y, por slide con foto, los ids que caben en su diseño ya elegido."""
    elegida = {n: fotos.get(h.campo) for n, h in enumerate(fotos.huecos)}
    por_slide: dict[int, list[str]] = {}
    ids: dict[str, FotoCandidata] = {}
    for sha in fotos.imagenes:
        for n, hueco in enumerate(fotos.huecos):
            opcion = fotos.opciones.get((n, sha))
            if elegida[n] is None or opcion is None or opcion[2].disposicion != elegida[n].disposicion:
                continue
            if sha not in ids:
                if len(ids) >= config.CRITICO_MAX_FOTOS:
                    break
                ids[sha] = FotoCandidata(f"f{len(ids) + 1}", sha, opcion[2].pagina, opcion[2].datos)
            por_slide.setdefault(hueco.slide, []).append(ids[sha].id)
    return list(ids.values()), por_slide


async def _describir(cliente: ClienteAsesor, foto: FotoCandidata) -> tuple[str, bool] | None:
    """(descripción, útil) de una foto, o None si el modelo no pudo (esa foto queda afuera de la elección).
    No es útil un logo suelto, una imagen que no se entiende ni un collage."""
    partes = [
        {"type": "text", "text": "Describe esta foto según tus reglas."},
        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(foto.datos).decode()}},
    ]
    try:
        dato, _ = await cliente.pedir(
            cargar_prompt("critico_describir"), partes,
            lambda d: isinstance(d.get("descripcion"), str) and d["descripcion"].strip() != "",
        )
    except AsesorNoDisponible as exc:
        log.warning("Crítico visual: no se pudo describir la foto %s (página %d): %s", foto.id, foto.pagina, exc.mensaje)
        return None
    # Un collage (dos fotos pegadas) recortado en el hueco parte una escena a la mitad: no se ofrece.
    return _recortar(dato["descripcion"], DESCRIPCION_MAX), dato.get("util") is not False and dato.get("collage") is not True


def mensaje_elegir(textos: Mapping[int, str], por_slide: Mapping[int, list[str]],
                   descripciones: Mapping[str, str]) -> str:
    """El pedido del paso 2: cada slide con su texto y las fotos que caben en él (con lo que se ve en cada una)."""
    bloques = []
    for slide in sorted(por_slide):
        opciones = [i for i in por_slide[slide] if i in descripciones]
        if not opciones:
            continue
        lineas = [f"Slide {slide}: {textos.get(slide, '').strip()}", "Fotos que caben:"]
        lineas += [f"- {i}: {descripciones[i]}" for i in opciones]
        bloques.append("\n".join(lineas))
    return "\n\n".join(bloques)


# Palabras que hacen de un motivo una frase y no una lista de palabras sueltas: un verbo de enlace o un conector.
# «con» no cuenta: también aparece en las listas («edificio con jardines hogar»).
_ENLACES = frozenset({
    "muestra", "muestran", "se", "ve", "ven", "es", "son", "esta", "está", "están", "hay", "aparece", "aparecen",
    "habla", "nombra", "ilustra", "porque", "como", "donde", "que",
})
MOTIVO_PALABRAS_MIN = 4


def motivo_legible(motivo: Any, descripcion: str) -> str:
    """El motivo del crítico si es una frase; si no, una frase armada con lo que se ve (la descripción del paso 1).
    Llama 4 Scout a veces devuelve palabras sueltas («mujer en una puerta control», run_ef2e259e) y la burbuja del
    lienzo las muestra 2 s: así no se lee como un error."""
    texto = _recortar(motivo, MOTIVO_MAX)
    palabras = texto.casefold().replace(",", " ").split()
    if len(palabras) >= MOTIVO_PALABRAS_MIN and _ENLACES.intersection(palabras):
        return texto
    visto = _recortar(descripcion, MOTIVO_MAX - len("Muestra .")).rstrip(".")
    if not visto:
        return "Es la foto que mejor ilustra el texto."
    return f"Muestra {visto[0].lower()}{visto[1:]}."


# Ideas abstractas: una foto no las MUESTRA, solo las simboliza (run_ef2e259e: «una llave… que es alguien
# controlando su vida»). Sin tildes y en minúscula. Por RAÍZ, para cubrir las formas del verbo («controla»,
# «moldees», «diseñadas»); las de «vivir» van enteras porque la raíz «viv» se llevaría «vivienda», que sí se ve.
ABSTRACTAS = frozenset({"vida", "vidas", "vive", "vives", "vivir", "vivas", "viva", "vivo", "vivimos", "paz", "dar"})
RAICES_ABSTRACTAS = (
    "libert", "libre", "control", "moment", "tiempo", "ritmo", "calma", "tranquil", "bienestar", "equilibr",
    "esencia", "experiencia", "sensacion", "manera", "forma", "estilo", "intencion", "cuidado", "ruido", "silencio",
    "espacio", "futuro", "sueno", "confianza", "segur", "comodidad", "elegi", "elige", "moldea", "moldee", "modo",
    "conex", "conect", "disen", "pensad", "decid", "disfrut",
)
# Conectores: no nombran nada que se vea («controlar cómo vives» sigue siendo abstracta).
VACIAS = frozenset({"como", "para", "cada", "desde", "entre", "sobre", "donde", "cuando", "todo", "toda", "todos",
                    "todas", "tu", "tus", "su", "sus", "mas", "muy", "este", "esta", "estos", "estas"})
_PALABRA_NOMBRA = re.compile(r"[^\W\d_]+")


def _normalizar(texto: str) -> list[str]:
    sin_tildes = unicodedata.normalize("NFKD", str(texto).casefold())
    return _PALABRA_NOMBRA.findall("".join(c for c in sin_tildes if not unicodedata.combining(c)))


def vinculo_concreto(nombra: Any, texto_slide: str) -> bool:
    """El crítico juzga, el código comprueba: lo que la foto muestra tiene que estar NOMBRADO en el texto del slide
    (palabras seguidas, sin tildes ni mayúsculas) y no ser solo ideas abstractas. Si no, la propuesta no cuenta."""
    palabras = _normalizar(nombra or "")
    if not any(len(p) >= 3 and p not in ABSTRACTAS and p not in VACIAS and not p.startswith(RAICES_ABSTRACTAS)
               for p in palabras):
        return False
    texto = _normalizar(texto_slide)
    n = len(palabras)
    return any(texto[i:i + n] == palabras for i in range(len(texto) - n + 1))


def _elecciones(dato: Mapping[str, Any], por_slide: Mapping[int, list[str]],
                descripciones: Mapping[str, str],
                textos: Mapping[int, str] | None = None) -> dict[int, list[tuple[str, str]]]:
    """{slide: [(id de foto, motivo), …]} en el orden del crítico, solo con lo válido: slide ofrecido y fotos
    ofrecidas para ese slide, sin repetir dentro del slide. Entre slides SÍ puede repetir: el código reparte
    (Llama 4 Scout ponía la misma foto en los 5 slides aunque se le pedía no repetir).
    Con `textos`, además, cada foto tiene que traer un vínculo concreto (`vinculo_concreto`)."""
    salida: dict[int, list[tuple[str, str]]] = {}
    for item in dato.get("slides") or []:
        if not isinstance(item, Mapping):
            continue
        slide = item.get("slide")
        if not isinstance(slide, int) or isinstance(slide, bool) or slide in salida:
            continue
        lista: list[tuple[str, str]] = []
        for opcion in item.get("fotos") or []:
            if not isinstance(opcion, Mapping):
                continue
            foto = opcion.get("foto")
            if foto not in por_slide.get(slide, []) or foto not in descripciones or foto in (i for i, _ in lista):
                continue
            if textos is not None and not vinculo_concreto(opcion.get("palabra_del_texto"), textos.get(slide, "")):
                log.info("Crítico visual: slide %d, %s no cuenta (vínculo no concreto: «%s»)",
                         slide, foto, opcion.get("palabra_del_texto"))
                continue
            lista.append((foto, motivo_legible(opcion.get("motivo"), descripciones[foto])))
            if len(lista) == PUESTOS_MAX:
                break
        if lista:
            salida[slide] = lista
    return salida


class Criticas(list):
    """Las propuestas del crítico (lista de `Critica`) y, aparte, las imágenes que descartó al mirarlas (un collage
    o un logo): el reparto por código las deja como último recurso (`reasignar_por_tema(..., descartadas)`)."""

    descartadas: frozenset[str] = frozenset()


def preferidas_de(criticas: list[Critica]) -> dict[int, list[str]]:
    """{slide: [imagen, …]} en el orden del crítico, para `reasignar_por_tema`."""
    salida: dict[int, list[str]] = {}
    for c in sorted(criticas, key=lambda c: (c.slide, c.puesto)):
        salida.setdefault(c.slide, []).append(c.sha)
    return salida


async def _describir_o_recordar(cliente: ClienteAsesor, foto: FotoCandidata,
                                memoria: MemoriaVistas | None) -> tuple[str, bool] | None:
    """La descripción guardada de esta foto si ya se hizo; si no, la pide al modelo y la guarda para la próxima."""
    if memoria is not None:
        recordada = await asyncio.to_thread(memoria.leer, foto.sha)
        if recordada is not None:
            return recordada
    descrita = await _describir(cliente, foto)
    if memoria is not None and descrita is not None:
        await asyncio.to_thread(memoria.guardar, foto.sha, *descrita)
    return descrita


async def criticar_fotos(cliente: ClienteAsesor, fotos: Any, textos: Mapping[int, str],
                         cliente_elegir: ClienteAsesor | None = None, memoria: MemoriaVistas | None = None) -> Criticas:
    """Las propuestas del crítico (hasta 3 por slide con foto, con su puesto); [] si no hay nada que decidir o si el modelo no ayudó.
    `cliente` ve las fotos (paso 1); `cliente_elegir` (o el mismo) elige con texto solo (paso 2). Con `memoria`, una
    foto ya descrita antes no se vuelve a mandar al modelo."""
    if not isinstance(fotos, FotosElegidas) or not fotos:
        return []
    candidatas, por_slide = ofrecidas(fotos)
    if not candidatas or not por_slide:
        return []
    descritas = await asyncio.gather(*(_describir_o_recordar(cliente, f, memoria) for f in candidatas))
    if memoria is not None:
        log.info("Crítico visual: %d de %d fotos ya estaban descritas (no se mandan al modelo)", memoria.recordadas, len(candidatas))
    descripciones = {f.id: d[0] for f, d in zip(candidatas, descritas) if d is not None and d[1]}
    descartadas = frozenset(f.sha for f, d in zip(candidatas, descritas) if d is not None and not d[1])
    if not descripciones:
        return _criticas([], descartadas)
    usuario = mensaje_elegir(textos, por_slide, descripciones)
    try:
        dato, modelo = await (cliente_elegir or cliente).pedir(
            cargar_prompt("critico_elegir"), usuario, lambda d: bool(_elecciones(d, por_slide, descripciones)),
        )
    except AsesorNoDisponible as exc:
        log.warning("Crítico visual: no pudo elegir las fotos (%s); quedan las del reparto por código", exc.mensaje)
        return _criticas([], descartadas)
    por_id = {f.id: f for f in candidatas}
    criticas = _criticas([
        Critica(slide, por_id[i].sha, por_id[i].pagina, descripciones[i], motivo, modelo, puesto)
        for slide, lista in sorted(_elecciones(dato, por_slide, descripciones, textos).items())
        for puesto, (i, motivo) in enumerate(lista, start=1)
    ], descartadas)
    for c in criticas:
        log.info("Crítico visual: slide %d, puesto %d ← página %d («%s»): %s",
                 c.slide, c.puesto, c.pagina, c.descripcion, c.motivo)
    return criticas


def _criticas(lista: list[Critica], descartadas: frozenset[str]) -> Criticas:
    salida = Criticas(lista)
    salida.descartadas = descartadas
    return salida


async def criticar_fotos_real(fotos: Any, textos: Mapping[int, str], dueno: str | None = None) -> Criticas:
    """El crítico con el cliente real de Cloudflare (sus propios modelos, ver config.CRITICO_MODELOS), recordando
    las fotos que ese dueño ya hizo describir."""
    memoria = MemoriaVistas(crear_almacen(), dueno) if dueno else None
    return await criticar_fotos(ClienteAsesor(modelos=config.CRITICO_MODELOS), fotos, textos,
                                ClienteAsesor(modelos=config.CRITICO_MODELOS_ELEGIR,
                                              timeout_seg=config.CRITICO_ELEGIR_TIMEOUT_SEG), memoria)
