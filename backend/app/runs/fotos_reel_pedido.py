"""RV3k · Fotos para el Reel que se pide DESPUÉS, desde un póster o un carrusel ya aprobado.

La pieza aprobada no se toca: no se emite ningún evento (el run ya terminó y sus eventos son inmutables). Las fotos se
guardan como imágenes del run con el prefijo `reel-`, así el Reel las muestra por la misma ruta de siempre y el MP4 las
acepta con su misma regla («la foto es de este run»). Se nombran por su contenido: cambiar una foto cambia la URL y el
navegador nunca muestra la anterior.
"""

import asyncio
import hashlib
import logging
from collections.abc import Awaitable, Callable
from pathlib import Path
from types import SimpleNamespace
from typing import Any

from app.agentes.foto_de_fuente import Hueco, preparar_fotos
from app.agentes.fotos_propias import LICENCIA_PROPIA, faltantes, preparar_fotos_propias
from app.fuentes.fotos import carpeta_fotos
from app.runs.orquestador_reel import ALTO_FOTO_REEL, ANCHO_FOTO_REEL, RECORTE_4_5
from app.runs.registro import Ejecucion

log = logging.getLogger(__name__)

PREFIJO = "reel-"
ENTERA = f"{PREFIJO}entera-"  # las de la persona, sin recortar: la pantalla rehace las guardadas antes (`fotosAlDia`)
ORIGENES = ("pdf", "mias")
MAX_ESCENAS_CON_FOTO = 6  # la portada y hasta 5 de desarrollo (guionDesdeEstado.ts); el cierre nunca lleva


def pdf_del_run(ejecucion: Ejecucion, carpeta: Path) -> str | None:
    """El PDF de la fuente del run, si es un PDF y todavía está guardado (las fuentes vencen)."""
    nombre = str((ejecucion.entrada or {}).get("fuente", {}).get("referencia") or "")
    if Path(nombre).name != nombre or Path(nombre).suffix.lower() != ".pdf":
        return None
    return nombre if (carpeta / nombre).is_file() else None


def validar_pedido(cuerpo: Any, ejecucion: Ejecucion, carpeta: Path) -> list[str]:
    """Los motivos por los que el pedido no sirve ([] = sirve)."""
    if not isinstance(cuerpo, dict) or cuerpo.get("origen") not in ORIGENES:
        return ["Elige de dónde salen las fotos: del PDF o tuyas."]
    escenas, propias = cuerpo.get("escenas"), cuerpo.get("propias", [])
    if type(escenas) is not int or not 1 <= escenas <= MAX_ESCENAS_CON_FOTO:
        return [f"El Reel lleva fotos en 1 a {MAX_ESCENAS_CON_FOTO} escenas."]
    if not isinstance(propias, list) or any(
        not isinstance(p, dict) or type(p.get("escena")) is not int or not 1 <= p["escena"] <= escenas
        or not isinstance(p.get("archivo"), str) for p in propias
    ) or len({p["escena"] for p in propias}) != len(propias):
        return ["Cada foto tuya va en una escena distinta del Reel."]
    if perdidas := faltantes(propias, carpeta_fotos(carpeta)):
        return [f"No está la foto «{n}» en tus fotos." for n in perdidas]
    if cuerpo["origen"] == "mias":
        return [] if propias else ["Elige al menos una foto."]
    licencia = cuerpo.get("licencia")
    if not isinstance(licencia, str) or not 2 <= len(licencia.strip()) <= 120:
        return ["Escribe la licencia de las fotos del PDF."]
    return [] if pdf_del_run(ejecucion, carpeta) else ["El PDF de esta pieza ya no está guardado: usa tus fotos."]


async def preparar(
    ejecucion: Ejecucion, cuerpo: dict, carpeta: Path, del_pdf: Callable[..., Awaitable[dict]] = preparar_fotos,
    en_uso: frozenset[str] | set[str] = frozenset(),
) -> dict[int, dict[str, str]]:
    """{escena: {src, alt}} con las fotos ya listas y guardadas en el run. Las propias mandan en su escena y, con
    «Del PDF», el PDF llena las otras. Un pedido nuevo reemplaza las fotos del anterior,
    menos las `en_uso` (RV5: las del Reel guardado, que sigue a la vista hasta que se arme el nuevo)."""
    imagenes = [{"archivo": p["archivo"], "slide": p["escena"]} for p in cuerpo.get("propias", [])]
    huecos = [Hueco(n, f"foto_{n}", ANCHO_FOTO_REEL, ALTO_FOTO_REEL) for n in range(1, cuerpo["escenas"] + 1)]
    propias = await asyncio.to_thread(preparar_fotos_propias, imagenes, huecos, carpeta_fotos(carpeta), ALTO_FOTO_REEL) if imagenes else {}
    fotos: dict[str, Any] = {}
    licencia = LICENCIA_PROPIA
    if cuerpo["origen"] == "pdf":
        licencia = cuerpo["licencia"].strip()
        libres = [Hueco(h.slide, h.campo, h.ancho, h.alto, alternativas=(RECORTE_4_5,)) for h in huecos if h.campo not in propias]
        if libres:
            fuente = SimpleNamespace(referencia=pdf_del_run(ejecucion, carpeta))
            fotos = dict(await del_pdf(fuente, libres, carpeta=carpeta))
    fotos.update(propias)

    salida: dict[int, dict[str, str]] = {}
    nuevas = {}
    for campo, foto in fotos.items():
        referencia = f"{ENTERA if campo in propias else PREFIJO}{hashlib.sha256(foto.datos).hexdigest()[:16]}"
        nuevas[referencia] = foto
        salida[int(campo.split("_")[1])] = {
            "src": f"/api/runs/{ejecucion.run_id}/imagenes/{referencia}", "alt": foto.texto_alternativo[:200],
        }
    if nuevas:  # sin fotos útiles no se borra nada: el Reel anterior sigue entero
        ejecucion.quitar_imagenes(PREFIJO, salvo=set(nuevas) | en_uso)
        for referencia, foto in nuevas.items():
            ejecucion.guardar_imagen(referencia, foto.datos, foto.mime)
        ejecucion.avisar_cambio()
        # El permiso de la persona no viaja en los eventos (el run ya terminó): queda en el registro del servidor.
        log.info("Run %s: %d fotos para el Reel (origen %s, licencia %r)", ejecucion.run_id, len(salida), cuerpo["origen"], licencia)
    return dict(sorted(salida.items()))
