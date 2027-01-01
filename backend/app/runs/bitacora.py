"""SD2 (P2c) · Registros que solo se agregan (métricas y rechazos), en disco o en la nube.

Con `ALMACEN=local`, un `.jsonl`: una línea por registro. Con `ALMACEN=oci`, un objeto por registro
(`aprendizaje/<nombre>/<fecha>_<run>_<huella>.json`): Object Storage no permite agregar líneas, y así dos escrituras a la
vez no se pisan. Un registro no cambia nunca, así que el que ya se leyó queda en memoria.
La huella sale del contenido: copiar o reintentar dos veces el mismo registro no lo duplica.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
import threading
from collections.abc import Mapping
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app import config
from app.almacen import Almacen, AlmacenError, crear_almacen

_log = logging.getLogger(__name__)
_memoria: dict[str, dict] = {}
_leyendo = threading.Lock()  # una sola lectura grande a la vez: quien llega en el medio usa lo que trajo la primera
_candado = threading.Lock()  # el archivo de pendientes lo escriben hilos distintos


def en_la_nube() -> bool:
    return config.ALMACEN == "oci"


def _prefijo(ruta: Path) -> str:
    return f"aprendizaje/{ruta.stem}/"


def _pendientes(ruta: Path) -> Path:
    return ruta.with_name(f"{ruta.stem}.pendientes.jsonl")


def _texto(registro: Mapping[str, Any]) -> str:
    return json.dumps(registro, ensure_ascii=False)


def clave_de(ruta: Path, registro: Mapping[str, Any]) -> str:
    """Empieza con la fecha en UTC: ordenadas por nombre, quedan en el orden en que pasaron."""
    try:
        fecha = datetime.fromisoformat(str(registro.get("fecha"))).astimezone(timezone.utc).strftime("%Y%m%dT%H%M%S")
    except ValueError:
        fecha = "00000000T000000"
    run = re.sub(r"[^A-Za-z0-9_-]", "", str(registro.get("run_id") or ""))[:60] or "sin-run"
    return f"{_prefijo(ruta)}{fecha}_{run}_{hashlib.sha256(_texto(registro).encode()).hexdigest()[:12]}.json"


def _agregar_linea(ruta: Path, registro: Mapping[str, Any]) -> None:
    ruta.parent.mkdir(parents=True, exist_ok=True)
    with _candado, ruta.open("a", encoding="utf-8") as f:
        f.write(_texto(registro) + "\n")


def leer_lineas(ruta: Path) -> list[dict]:
    """Los registros de un `.jsonl`; [] si no existe. Salta las líneas malformadas."""
    if not ruta.is_file():
        return []
    salida: list[dict] = []
    for linea in ruta.read_text(encoding="utf-8").splitlines():
        try:
            dato = json.loads(linea)
        except json.JSONDecodeError:
            continue
        if isinstance(dato, dict):
            salida.append(dato)
    return salida


def agregar(ruta: Path, registro: Mapping[str, Any]) -> None:
    """Guarda un registro. Si la nube no responde queda en el disco y `subir_pendientes` lo sube después: lo que
    decidió una persona no se puede volver a crear."""
    if not en_la_nube():
        return _agregar_linea(ruta, registro)
    try:
        crear_almacen().guardar(clave_de(ruta, registro), _texto(registro).encode(), "application/json")
    except AlmacenError as exc:
        _agregar_linea(_pendientes(ruta), registro)
        _log.warning("El registro quedó en el disco hasta que vuelva la nube: %s", exc)


def leer(ruta: Path) -> list[dict]:
    """Todos los registros, del más viejo al más nuevo. Con la nube caída lanza AlmacenError (no «no hay nada»)."""
    if not en_la_nube():
        return leer_lineas(ruta)
    almacen = crear_almacen()
    claves = almacen.listar(_prefijo(ruta))
    if any(c not in _memoria for c in claves):
        with _leyendo:
            nuevas = [c for c in claves if c not in _memoria]
            with ThreadPoolExecutor(8) as hilos:
                for clave, datos in zip(nuevas, hilos.map(almacen.leer, nuevas)):
                    try:
                        dato = json.loads(datos) if datos else None
                    except ValueError:
                        dato = None
                    if isinstance(dato, dict):
                        _memoria[clave] = dato
    # Los que esperan en el disco también cuentan: la persona ve lo que acaba de decidir.
    en_nube = set(claves)
    esperan = [r for r in leer_lineas(_pendientes(ruta)) if clave_de(ruta, r) not in en_nube]
    return [_memoria[c] for c in claves if c in _memoria] + esperan


def precargar() -> None:
    """Al arrancar: trae de la nube lo que usan «Mis métricas» y «Mis piezas». Es un archivo por registro y la primera
    lectura tarda segundos; así la hace el servidor y no la persona que entra primero."""
    if not en_la_nube():
        return
    for ruta in (config.METRICAS_ARCHIVO, config.RECHAZOS_ARCHIVO):
        try:
            leer(ruta)
        except AlmacenError as exc:  # sin nube al arrancar: se leerá cuando alguien lo pida
            _log.warning("No se pudo adelantar la lectura de %s: %s", ruta.stem, exc)


def subir(ruta: Path, registros: list[dict], almacen: Almacen) -> int:
    """Sube los que falten y comprueba que llegaron todos. Devuelve cuántos subió; lanza AlmacenError si falta alguno."""
    pendientes = {clave_de(ruta, r): _texto(r).encode() for r in registros}
    faltan = [c for c in pendientes if c not in set(almacen.listar(_prefijo(ruta)))]
    with ThreadPoolExecutor(6) as hilos:
        list(hilos.map(lambda c: almacen.guardar(c, pendientes[c], "application/json"), faltan))
        iguales = list(hilos.map(lambda c: almacen.leer(c) == pendientes[c], pendientes))
    if not all(iguales):
        raise AlmacenError(f"{iguales.count(False)} registros de {ruta.stem} no quedaron iguales en la nube.")
    return len(faltan)


def _reescribir_sin(archivo: Path, campo: str, valor: str) -> int:
    """Quita de un `.jsonl` los registros con ese valor (de un usuario o de una pieza). Con `_candado` tomado."""
    registros = leer_lineas(archivo)
    quedan = [r for r in registros if r.get(campo) != valor]
    if len(quedan) < len(registros):
        temporal = archivo.with_suffix(".tmp")
        temporal.write_text("".join(_texto(r) + "\n" for r in quedan), encoding="utf-8")
        temporal.replace(archivo)
    return len(registros) - len(quedan)


def borrar_de(ruta: Path, dueno: str) -> int:
    """Borra los registros de un usuario (elimina su cuenta). Devuelve cuántos eran."""
    if not en_la_nube():
        with _candado:
            return _reescribir_sin(ruta, "dueno", dueno)
    leer(ruta)  # deja en memoria los que falten: ahí se ve de quién es cada uno
    claves = [c for c, r in list(_memoria.items()) if c.startswith(_prefijo(ruta)) and r.get("dueno") == dueno]
    with ThreadPoolExecutor(8) as hilos:
        list(hilos.map(crear_almacen().borrar, claves))
    for clave in claves:
        _memoria.pop(clave, None)
    with _candado:
        return len(claves) + _reescribir_sin(_pendientes(ruta), "dueno", dueno)


def borrar_run(ruta: Path, run_id: str) -> int:
    """UF3 · Borra los registros de una pieza. El nombre de cada objeto trae su run: no hace falta leerlos."""
    if not en_la_nube():
        with _candado:
            return _reescribir_sin(ruta, "run_id", run_id)
    almacen = crear_almacen()
    claves = [c for c in almacen.listar(_prefijo(ruta)) if f"_{run_id}_" in c]
    for clave in claves:
        almacen.borrar(clave)
        _memoria.pop(clave, None)
    with _candado:
        return len(claves) + _reescribir_sin(_pendientes(ruta), "run_id", run_id)


def subir_pendientes() -> int:
    """Sube lo que quedó en el disco mientras la nube no respondía."""
    subidos = 0
    for ruta in (config.METRICAS_ARCHIVO, config.RECHAZOS_ARCHIVO):
        archivo = _pendientes(ruta)
        if not en_la_nube() or not archivo.is_file():
            continue
        try:
            with _candado:  # nadie agrega una línea entre que se sube y se borra
                subidos += subir(ruta, leer_lineas(archivo), crear_almacen())
                archivo.unlink()
        except (AlmacenError, OSError) as exc:
            _log.warning("Siguen pendientes registros de %s: %s", ruta.stem, exc)
    return subidos
