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
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from app import config
from app.agentes.cliente_asesor import AsesorNoDisponible, ClienteAsesor
from app.agentes.comun import cargar_prompt
from app.agentes.foto_de_fuente import FotosElegidas

log = logging.getLogger(__name__)

DESCRIPCION_MAX = 200
MOTIVO_MAX = 160


@dataclass(frozen=True)
class FotoCandidata:
    id: str  # «f1», «f2»…: lo que ve el modelo (nunca el hash)
    sha: str
    pagina: int
    datos: bytes  # un recorte de esa foto (JPEG)


@dataclass(frozen=True)
class Critica:
    """Lo que decidió el crítico para un slide (lo muestra el lienzo en la tanda 2b)."""

    slide: int
    sha: str
    pagina: int
    descripcion: str
    motivo: str
    modelo: str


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
    """(descripción, útil) de una foto, o None si el modelo no pudo (esa foto queda afuera de la elección)."""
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
    return _recortar(dato["descripcion"], DESCRIPCION_MAX), dato.get("util") is not False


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


def _elecciones(dato: Mapping[str, Any], por_slide: Mapping[int, list[str]],
                descripciones: Mapping[str, str]) -> dict[int, tuple[str, str]]:
    """{slide: (id de foto, motivo)} válidas: slide ofrecido, foto ofrecida para ese slide, sin repetir foto."""
    salida: dict[int, tuple[str, str]] = {}
    usadas: set[str] = set()
    for item in dato.get("slides") or []:
        if not isinstance(item, Mapping):
            continue
        slide, foto = item.get("slide"), item.get("foto")
        if not isinstance(slide, int) or isinstance(slide, bool) or slide in salida:
            continue
        if foto not in por_slide.get(slide, []) or foto not in descripciones or foto in usadas:
            continue
        usadas.add(foto)
        salida[slide] = (foto, _recortar(item.get("motivo") or "Es la foto que mejor ilustra el texto.", MOTIVO_MAX))
    return salida


async def criticar_fotos(cliente: ClienteAsesor, fotos: Any, textos: Mapping[int, str]) -> list[Critica]:
    """Las decisiones del crítico, una por slide con foto; [] si no hay nada que decidir o si el modelo no ayudó."""
    if not isinstance(fotos, FotosElegidas) or not fotos:
        return []
    candidatas, por_slide = ofrecidas(fotos)
    if not candidatas or not por_slide:
        return []
    descritas = await asyncio.gather(*(_describir(cliente, f) for f in candidatas))
    descripciones = {f.id: d[0] for f, d in zip(candidatas, descritas) if d is not None and d[1]}
    if not descripciones:
        return []
    usuario = mensaje_elegir(textos, por_slide, descripciones)
    try:
        dato, modelo = await cliente.pedir(
            cargar_prompt("critico_elegir"), usuario, lambda d: bool(_elecciones(d, por_slide, descripciones)),
        )
    except AsesorNoDisponible as exc:
        log.warning("Crítico visual: no pudo elegir las fotos (%s); quedan las del reparto por código", exc.mensaje)
        return []
    por_id = {f.id: f for f in candidatas}
    criticas = [
        Critica(slide, por_id[i].sha, por_id[i].pagina, descripciones[i], motivo, modelo)
        for slide, (i, motivo) in sorted(_elecciones(dato, por_slide, descripciones).items())
    ]
    for c in criticas:
        log.info("Crítico visual: slide %d ← foto de la página %d («%s»): %s", c.slide, c.pagina, c.descripcion, c.motivo)
    return criticas


async def criticar_fotos_real(fotos: Any, textos: Mapping[int, str]) -> list[Critica]:
    """El crítico con el cliente real de Cloudflare (sus propios modelos, ver config.CRITICO_MODELOS)."""
    return await criticar_fotos(ClienteAsesor(modelos=config.CRITICO_MODELOS), fotos, textos)
