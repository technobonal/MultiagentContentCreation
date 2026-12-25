"""SD2 (P2c-2) · Las fuentes y fotos que sube cada usuario, en OCI y con vencimiento.

Con `ALMACEN=oci` lo subido vive en `subidas/<dueño>/fuentes/` y `subidas/<dueño>/fotos/`. En el disco queda una copia
temporal por usuario (el resto del código sigue leyendo una carpeta) que se borra a las `VIDEOS_TEMP_HORAS` sin uso.
A los `SUBIDAS_DIAS` de subido, el archivo se borra de los dos lados. Los carruseles ya hechos no lo necesitan: guardan
su texto y su copia recortada de cada foto.
Con `ALMACEN=local` la carpeta de fuentes es el lugar definitivo: acá no se sube ni se borra nada.
"""
from __future__ import annotations

import logging
import os
import shutil
import threading
import time
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app import config
from app.almacen import AlmacenError, crear_almacen
from app.fuentes import lecturas_ocr

_log = logging.getLogger(__name__)
RAIZ = "subidas/"
_FRESCO_SEG = 600.0  # cada cuánto se vuelve a mirar la nube: cada consulta gasta un pedido del plan
_IGUAL_SEG = 300  # la hora de la nube y la del disco difieren en lo que tarda la subida
_candados: defaultdict[str, threading.RLock] = defaultdict(threading.RLock)
_al_dia: dict[str, float] = {}


def en_la_nube() -> bool:
    return config.ALMACEN == "oci"


def _plazo() -> timedelta | None:
    return timedelta(days=config.SUBIDAS_DIAS) if en_la_nube() and config.SUBIDAS_DIAS > 0 else None


def vence(subida: float) -> str | None:
    """Cuándo se borra (ISO) lo subido en ese momento; None si no vence."""
    plazo = _plazo()
    return (datetime.fromtimestamp(subida, timezone.utc) + plazo).isoformat(timespec="seconds") if plazo else None


def _vencido(fecha: datetime, ahora: datetime) -> bool:
    plazo = _plazo()
    return plazo is not None and fecha + plazo <= ahora


def _ruta(clave: str) -> Path:
    """`subidas/<dueño>/fuentes/a.pdf` → `<temporal>/<dueño>/a.pdf`; las fotos, en su subcarpeta."""
    _, dueno, tipo, nombre = clave.split("/")
    carpeta = config.SUBIDAS_TEMP_DIR / dueno
    return (carpeta / "fotos" if tipo == "fotos" else carpeta) / nombre


def _clave(ruta: Path) -> str | None:
    """La clave de un archivo de la copia temporal; None si no es de ahí (`ALMACEN=local`)."""
    try:
        partes = ruta.relative_to(config.SUBIDAS_TEMP_DIR).parts
    except ValueError:
        return None
    if len(partes) == 2:
        return f"{RAIZ}{partes[0]}/fuentes/{partes[1]}"
    return f"{RAIZ}{partes[0]}/fotos/{partes[2]}" if len(partes) == 3 and partes[1] == "fotos" else None


def _quitar_del_disco(ruta: Path) -> None:
    ruta.unlink(missing_ok=True)
    for mini in ruta.parent.glob(".miniaturas/*"):
        (mini / f"{ruta.name}.jpg").unlink(missing_ok=True)


def _bajar(clave: str, fecha: datetime) -> None:
    ruta = _ruta(clave)
    if ruta.is_file() and abs(ruta.stat().st_mtime - fecha.timestamp()) <= _IGUAL_SEG:
        return
    datos = crear_almacen().leer(clave)
    if datos is None:
        return
    ruta.parent.mkdir(parents=True, exist_ok=True)
    temporal = ruta.with_name(f".{ruta.name}.bajando")
    temporal.write_bytes(datos)
    os.utime(temporal, (fecha.timestamp(), fecha.timestamp()))  # la lista muestra cuándo se subió, no cuándo se bajó
    os.replace(temporal, ruta)


def _igualar(dueno: str, carpeta: Path) -> None:
    ahora = datetime.now(timezone.utc)
    vigentes = {c: f for c, f in crear_almacen().fechas(f"{RAIZ}{dueno}/").items() if not _vencido(f, ahora)}
    with ThreadPoolExecutor(8) as hilos:
        list(hilos.map(lambda par: _bajar(*par), vigentes.items()))
    esperados = {_ruta(c) for c in vigentes}
    for ruta in [*carpeta.glob("*"), *carpeta.glob("fotos/*")]:
        # Lo recién escrito puede estar subiéndose en este momento: no se toca.
        if ruta.is_file() and ruta not in esperados and time.time() - ruta.stat().st_mtime > _IGUAL_SEG:
            _quitar_del_disco(ruta)


def carpeta_de(dueno: str) -> Path:
    """La carpeta con lo subido por ese dueño, al día con la nube. Usa la red: desde la API, en un hilo."""
    carpeta = config.SUBIDAS_TEMP_DIR / dueno
    with _candados[dueno]:
        if _al_dia.get(dueno, 0) <= time.monotonic() or not carpeta.is_dir():
            carpeta.mkdir(parents=True, exist_ok=True)
            try:
                _igualar(dueno, carpeta)
            except AlmacenError as exc:
                if dueno not in _al_dia:  # nunca se vio la nube: decir «no hay fuentes» sería mentira
                    raise
                _log.warning("Se usa la copia del disco de lo subido: %s", exc)
            _al_dia[dueno] = time.monotonic() + _FRESCO_SEG
        os.utime(carpeta)  # se usó: la limpieza cuenta desde ahora
    return carpeta


def publicar(ruta: Path) -> None:
    """Sube un archivo recién guardado. Si la nube falla, lo quita del disco y lanza AlmacenError: la persona ve que no
    se subió y lo repite, en lugar de perderlo después."""
    clave = _clave(ruta)
    if clave is None:
        return
    with _candados[clave.split("/")[1]]:
        try:
            crear_almacen().guardar(clave, ruta.read_bytes())
        except AlmacenError:
            ruta.unlink(missing_ok=True)
            raise


def quitar(ruta: Path) -> None:
    """Borra de la nube un archivo que se está por borrar del disco."""
    if (clave := _clave(ruta)) is not None:
        with _candados[clave.split("/")[1]]:
            crear_almacen().borrar(clave)


def borrar_de(dueno: str) -> int:
    """Todo lo subido por un usuario (elimina su cuenta), en la nube y en el disco. Devuelve cuántos archivos eran."""
    with _candados[dueno]:
        claves = crear_almacen().listar(f"{RAIZ}{dueno}/")
        with ThreadPoolExecutor(8) as hilos:
            list(hilos.map(crear_almacen().borrar, claves))
        shutil.rmtree(config.SUBIDAS_TEMP_DIR / dueno, ignore_errors=True)
        _al_dia.pop(dueno, None)
    return len(claves)


# ---------------------------------------------------------------- mantenimiento (ver app/video/archivo.py)


def vencer_subidas(ahora: datetime | None = None) -> int:
    """Borra lo subido hace más de SUBIDAS_DIAS. Devuelve cuántos archivos borró."""
    if _plazo() is None:
        return 0
    ahora = ahora or datetime.now(timezone.utc)
    borrados = 0
    try:
        for clave, fecha in crear_almacen().fechas(RAIZ).items():
            if _vencido(fecha, ahora):
                dueno = clave.split("/")[1]
                with _candados[dueno]:
                    if clave.lower().endswith(".pdf") and (datos := crear_almacen().leer(clave)):
                        lecturas_ocr.olvidar(dueno, datos, crear_almacen())  # RV3m: lo leído se va con su PDF
                    crear_almacen().borrar(clave)
                    _quitar_del_disco(_ruta(clave))
                borrados += 1
    except (AlmacenError, OSError) as exc:
        _log.warning("Vencimiento de fuentes y fotos a medias: %s", exc)
    if borrados:
        _log.info("Fuentes y fotos vencidas borradas: %s", borrados)
    return borrados


def limpiar_subidas(ahora: float | None = None) -> int:
    """Borra del disco la copia de los usuarios que hace rato no entran. La nube no se toca."""
    if not en_la_nube() or not config.SUBIDAS_TEMP_DIR.is_dir():
        return 0
    limite = (time.time() if ahora is None else ahora) - config.VIDEOS_TEMP_HORAS * 3600
    borradas = 0
    for carpeta in config.SUBIDAS_TEMP_DIR.iterdir():
        with _candados[carpeta.name]:
            if carpeta.is_dir() and carpeta.stat().st_mtime < limite:
                shutil.rmtree(carpeta, ignore_errors=True)
                _al_dia.pop(carpeta.name, None)
                borradas += 1
    return borradas


# ---------------------------------------------------------------- la carpeta de siempre (ALMACEN=local)


def archivos_del_disco() -> dict[str, Path]:
    """Lo que hay en `FUENTES_DIR`, con la clave que le toca en la nube (para medirlo y para copiarlo)."""
    raiz = config.FUENTES_DIR
    duenos = {"local": raiz, **{p.name: p for p in raiz.glob("usuarios/*") if p.is_dir()}}
    return {f"{RAIZ}{dueno}/{tipo}/{p.name}": p
            for dueno, carpeta in duenos.items()
            for tipo, donde in (("fuentes", carpeta), ("fotos", carpeta / "fotos"))
            if donde.is_dir()
            for p in donde.iterdir() if p.is_file() and not p.name.startswith(".")}
