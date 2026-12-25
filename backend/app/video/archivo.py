"""SD2 (P2b-2) · Dónde vive cada MP4.

Con `ALMACEN=oci` el video definitivo está en la nube (`videos/<run_id>/<nombre>`) y en el disco queda una copia
temporal: sirve para reproducirlo con saltos (Range) y se borra sola a las `VIDEOS_TEMP_HORAS` sin uso, siempre que ya
esté en la nube. A los `VIDEOS_DIAS` de hecho, el video se borra de la nube (`vencer`).
Con `ALMACEN=local` el disco es el lugar definitivo y acá no se sube ni se borra nada.
"""
from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import os
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from app import config
from app.almacen import AlmacenError, crear_almacen
from app.agentes.memoria_vistas import vencer_vistas
from app.fuentes.lecturas_ocr import vencer_lecturas
from app.fuentes.nube import limpiar_subidas, vencer_subidas
from app.runs.persistencia import OLVIDADOS
from app.runs.bitacora import subir_pendientes
from app.video.render import guardar_avisos, ruta_avisos, ruta_mp4

_log = logging.getLogger(__name__)


def _en_la_nube() -> bool:
    return config.ALMACEN == "oci"


def _clave(archivo: Path) -> str:
    return f"videos/{archivo.parent.name}/{archivo.name}"


def _subir(mp4: Path) -> None:
    almacen = crear_almacen()
    if ruta_avisos(mp4).is_file():  # primero los avisos: si el MP4 está en la nube, sus avisos también
        almacen.guardar(_clave(ruta_avisos(mp4)), ruta_avisos(mp4).read_bytes(), "application/json")
    almacen.guardar(_clave(mp4), mp4.read_bytes(), "video/mp4")


def _bajar(mp4: Path) -> bool:
    almacen = crear_almacen()
    datos = almacen.leer(_clave(mp4))
    if datos is None:
        return False
    avisos = almacen.leer(_clave(ruta_avisos(mp4)))
    mp4.parent.mkdir(parents=True, exist_ok=True)
    if avisos is not None:
        ruta_avisos(mp4).write_bytes(avisos)
    parcial = mp4.with_suffix(f".{time.monotonic_ns()}.parcial.mp4")  # dos pedidos a la vez no se pisan
    parcial.write_bytes(datos)
    parcial.replace(mp4)
    return True


async def buscar_mp4(run_id: str, nombre: str) -> Path | None:
    """El MP4 listo para leer del disco (lo baja de la nube si hace falta), o None si no existe.
    Lanza AlmacenError si la nube no responde."""
    mp4 = ruta_mp4(run_id, nombre)
    if mp4.is_file():
        if _en_la_nube():
            os.utime(mp4)  # se usó: la limpieza cuenta desde ahora
        return mp4
    if _en_la_nube() and await asyncio.to_thread(_bajar, mp4):
        return mp4
    return None


async def ya_renderizado(run_id: str, nombre: str) -> Path | None:
    """Como `buscar_mp4`, para decidir si hay que renderizar: con la nube caída, se renderiza."""
    try:
        return await buscar_mp4(run_id, nombre)
    except AlmacenError as exc:
        _log.warning("No se pudo buscar el video en la nube: %s", exc)
        return None


async def publicar_mp4(temporal: Path, mp4: Path, avisos: list[str]) -> None:
    """Deja el video terminado en su lugar y lo sube. Si la subida falla, el video igual queda disponible en el disco y
    `limpiar` lo vuelve a intentar (nunca borra lo que no está en la nube)."""
    if mp4.parent.name in OLVIDADOS:  # se eliminó la cuenta mientras se renderizaba
        temporal.unlink(missing_ok=True)
        return
    guardar_avisos(mp4, avisos)
    temporal.replace(mp4)  # el archivo final solo existe completo
    if not _en_la_nube():
        return
    try:
        await asyncio.to_thread(_subir, mp4)
    except AlmacenError as exc:
        _log.warning("El video quedó en el disco, no se pudo subir: %s", exc)
    await asyncio.to_thread(limpiar)


def limpiar(ahora: float | None = None) -> int:
    """Borra las copias temporales sin uso que ya están en la nube (las que falten, las sube). Devuelve cuántas borró.
    Solo mira la carpeta temporal: `VIDEOS_DIR` no se toca."""
    if not _en_la_nube():
        return 0
    limite = (time.time() if ahora is None else ahora) - config.VIDEOS_TEMP_HORAS * 3600
    borrados = 0
    try:
        viejos = [p for p in config.VIDEOS_TEMP_DIR.glob("*/*.mp4") if p.stat().st_mtime < limite]
        en_nube = set(crear_almacen().listar("videos/")) if viejos else set()
        for mp4 in viejos:
            if not mp4.name.endswith(".parcial.mp4") and _clave(mp4) not in en_nube:
                _subir(mp4)
            mp4.unlink(missing_ok=True)
            ruta_avisos(mp4).unlink(missing_ok=True)
            borrados += 1
    except (AlmacenError, OSError) as exc:  # sin nube, o alguien está mirando ese video: queda para la próxima
        _log.warning("Limpieza de videos temporales a medias: %s", exc)
    return borrados


# ---------------------------------------------------------------- vencimiento


def _vencen() -> bool:
    return _en_la_nube() and config.VIDEOS_DIAS > 0


def _videos_con_fecha(prefijo: str = "videos/") -> dict[str, datetime]:
    """Clave de cada MP4 de la nube -> cuándo se borra."""
    plazo = timedelta(days=config.VIDEOS_DIAS)
    return {c: f + plazo for c, f in crear_almacen().fechas(prefijo).items() if c.endswith(".mp4")}


async def vence(run_id: str, nombre: str) -> str | None:
    """Cuándo se borra este video (ISO), o None si no vence o no se sabe."""
    if not _vencen():
        return None
    clave = f"videos/{run_id}/{nombre}"
    try:
        fecha = (await asyncio.to_thread(_videos_con_fecha, clave)).get(clave)
    except AlmacenError:
        return None
    return fecha.isoformat(timespec="seconds") if fecha else None


def ya_vencio(cuando: str | None) -> bool:
    return bool(cuando) and datetime.fromisoformat(cuando) <= datetime.now(timezone.utc)


def por_vencer(runs: set[str]) -> list[dict]:
    """Los videos de esos runs que se borran en los próximos VIDEOS_AVISO_DIAS, el más urgente primero."""
    if not _vencen() or not runs:
        return []
    limite = datetime.now(timezone.utc) + timedelta(days=config.VIDEOS_AVISO_DIAS)
    salida = []
    for clave, fecha in _videos_con_fecha().items():
        _, run_id, nombre = clave.split("/")
        if run_id in runs and fecha <= limite:
            salida.append({"run_id": run_id, "nombre": nombre, "vence": fecha.isoformat(timespec="seconds")})
    return sorted(salida, key=lambda v: v["vence"])


def vencer(ahora: datetime | None = None) -> int:
    """Borra de la nube (y la copia temporal) los videos de más de VIDEOS_DIAS. Devuelve cuántos borró."""
    if not _vencen():
        return 0
    ahora = ahora or datetime.now(timezone.utc)
    borrados = 0
    try:
        for clave, fecha in _videos_con_fecha().items():
            if fecha > ahora:
                continue
            _, run_id, nombre = clave.split("/")
            copia = config.VIDEOS_TEMP_DIR / run_id / nombre
            try:  # primero la copia: si quedara, `limpiar` la volvería a subir
                copia.unlink(missing_ok=True)
            except OSError:  # alguien lo está mirando: se borra en la próxima vuelta
                continue
            ruta_avisos(copia).unlink(missing_ok=True)
            crear_almacen().borrar(clave)
            crear_almacen().borrar(_clave(ruta_avisos(copia)))
            borrados += 1
    except (AlmacenError, OSError) as exc:
        _log.warning("Vencimiento de videos a medias: %s", exc)
    if borrados:
        _log.info("Videos vencidos borrados de la nube: %s", borrados)
    return borrados


async def mantenimiento(cada_horas: float = 6, ademas: Sequence[Callable[[], Any]] = ()) -> None:
    """Mientras el servidor está prendido: sube lo pendiente, borra lo vencido y limpia las copias temporales."""
    while _en_la_nube():
        for tarea in (subir_pendientes, vencer, limpiar, vencer_subidas, vencer_vistas, vencer_lecturas, limpiar_subidas, *ademas):
            try:
                await asyncio.to_thread(tarea)
            except Exception:  # noqa: BLE001 - una vuelta fallida no apaga las siguientes
                _log.exception("Falló el mantenimiento: %s", tarea.__name__)
        await asyncio.sleep(cada_horas * 3600)


# ---------------------------------------------------------------- qué video es el Reel de cada run


def firma_reel(textos: Mapping[tuple[int, str], str], pedido: Any) -> str:
    """Cambia si cambian los textos aprobados o lo pedido (estilo, música): entonces el Reel anotado ya no sirve."""
    dato = [sorted([list(k), v] for k, v in textos.items()), pedido]
    return hashlib.sha256(json.dumps(dato, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


async def anotar_reel(run_id: str, nombre: str, firma: str, musica: str | None, cuando: str | None) -> None:
    """Recuerda el Reel del run: al reiniciar no se vuelve a hacer, y al vencer se sabe que existió."""
    if run_id in OLVIDADOS:
        return
    dato = json.dumps({"nombre": nombre, "firma": firma, "musica": musica, "vence": cuando}).encode()
    try:
        await asyncio.to_thread(lambda: crear_almacen().guardar(f"videos/{run_id}/reel.json", dato, "application/json"))
    except (AlmacenError, ValueError) as exc:
        _log.warning("No se pudo anotar el Reel de %s: %s", run_id, exc)


async def reel_anotado(run_id: str, firma: str) -> dict | None:
    crudo = await asyncio.to_thread(lambda: crear_almacen().leer(f"videos/{run_id}/reel.json"))
    try:
        dato = json.loads(crudo) if crudo else None
    except ValueError:
        return None
    return dato if isinstance(dato, dict) and dato.get("firma") == firma else None
