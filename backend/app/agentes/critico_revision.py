"""F4 tanda 3 · El crítico visual mira los slides YA ARMADOS y avisa si algo se ve mal (a pedido de la persona).

Recibe una captura de cada slide con foto (la misma vista que se exporta) y, por slide, pregunta a un modelo de
Cloudflare que ve imágenes si un recorte corta una cara o el tema, si el texto tapa lo importante, si la foto desentona
o si se ve mal. Solo avisa: el código arma el evento `revision_visual` y sus alertas ponen el slide en rojo en el
semáforo; nunca cambia nada. Un slide que el modelo no pudo revisar no cuenta como revisado (no es «sin problemas»).
"""
from __future__ import annotations

import asyncio
import base64
import io
import logging
from collections.abc import Mapping
from typing import Any

from app import config
from app.agentes.cliente_asesor import AsesorNoDisponible, ClienteAsesor
from app.agentes.comun import cargar_prompt

log = logging.getLogger(__name__)

TIPOS = ("recorte", "texto_tapa", "desentona", "calidad")
EXPLICACION_MAX = 200
PROBLEMAS_POR_SLIDE = 2  # más que eso es ruido para quien aprueba
LADO_REVISION = 640  # alto de la captura que ve el modelo (ancho proporcional): alcanza para ver caras y recortes


def reducir(png: bytes, alto: int = LADO_REVISION) -> bytes:
    """La captura en JPEG más chica: menos bytes por pedido y el modelo ve lo mismo."""
    from PIL import Image

    with Image.open(io.BytesIO(png)) as imagen:
        imagen = imagen.convert("RGB")
        if imagen.height > alto:
            imagen = imagen.resize((round(imagen.width * alto / imagen.height), alto))
        salida = io.BytesIO()
        imagen.save(salida, format="JPEG", quality=85)
        return salida.getvalue()


def _problemas(dato: Mapping[str, Any]) -> list[dict[str, str]] | None:
    """Los problemas válidos (tipo conocido, explicación no vacía), o None si la respuesta no tiene la forma pedida."""
    lista = dato.get("problemas")
    if not isinstance(lista, list):
        return None
    salida: list[dict[str, str]] = []
    for item in lista:
        if not isinstance(item, Mapping) or item.get("tipo") not in TIPOS:
            continue
        explicacion = " ".join(str(item.get("explicacion") or "").split())
        if not explicacion:
            continue
        if len(explicacion) > EXPLICACION_MAX:
            explicacion = explicacion[: EXPLICACION_MAX - 1].rstrip() + "…"
        if any(p["tipo"] == item["tipo"] for p in salida):
            continue  # un aviso por clase de problema
        salida.append({"tipo": item["tipo"], "explicacion": explicacion})
        if len(salida) == PROBLEMAS_POR_SLIDE:
            break
    return salida


async def _revisar(cliente: ClienteAsesor, slide: int, png: bytes) -> tuple[list[dict[str, str]], str] | None:
    """(problemas, modelo) de un slide, o None si ningún modelo pudo revisarlo."""
    partes = [
        {"type": "text", "text": f"Revisa el slide {slide} según tus reglas."},
        {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64," + base64.b64encode(reducir(png)).decode()}},
    ]
    try:
        dato, modelo = await cliente.pedir(cargar_prompt("critico_revisar"), partes, lambda d: _problemas(d) is not None)
    except AsesorNoDisponible as exc:
        log.warning("Crítico visual: no se pudo revisar el slide %d: %s", slide, exc.mensaje)
        return None
    return _problemas(dato) or [], modelo


async def revisar_slides(cliente: ClienteAsesor, capturas: Mapping[int, bytes]) -> dict[str, Any]:
    """El payload de `revision_visual` para estos slides (capturas PNG por número de slide).

    Lanza `AsesorNoDisponible` si no pudo revisar ninguno (no se registra una revisión vacía como si estuviera bien).
    """
    numeros = sorted(capturas)
    resultados = await asyncio.gather(*(_revisar(cliente, n, capturas[n]) for n in numeros))
    revisados = [(n, r) for n, r in zip(numeros, resultados) if r is not None]
    if not revisados:
        raise AsesorNoDisponible("El crítico visual no pudo revisar ningún slide: prueba de nuevo en un rato.")
    modelos = sorted({modelo for _, (_, modelo) in revisados})
    return {
        "modelo": ", ".join(modelos)[:400],
        "slides_revisados": len(revisados),
        "alertas": [{"slide": n, **p} for n, (problemas, _) in revisados for p in problemas],
    }


def cliente_revision() -> ClienteAsesor:
    """El cliente real: los mismos modelos que ven las fotos al elegirlas (config.CRITICO_MODELOS)."""
    return ClienteAsesor(modelos=config.CRITICO_MODELOS)
