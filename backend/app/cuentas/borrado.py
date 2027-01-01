"""SD2 · Eliminar una cuenta borra todo lo que esa persona dejó: videos, carruseles con sus fotos, métricas, rechazos y
uso del cupo, además de las fuentes y fotos que subió (`fuentes/nube.py`).

El orden importa: de quién es un run se sabe por su `run.json` o por sus métricas, así que esos dos se borran al final.
Si la nube falla a mitad de camino la cuenta sigue existiendo y, al repetir, se retoma lo que quedó.
Solo se borra lo que tiene EXACTAMENTE ese dueño: lo anterior a las cuentas («local») no se toca nunca.
"""
from __future__ import annotations

import logging
import shutil
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor

from app import config
from app.almacen import Almacen, crear_almacen
from app.agentes import memoria_vistas
from app.almacen.inventario import duenos_de
from app.correo.vencimientos import PREFIJO_AVISOS
from app.cuentas import DUENO_LOCAL, PREFIJO_CONFIRMAR, PREFIJO_RECUPERAR
from app.cuentas.cupo import PREFIJO_USO
from app.cuentas.logo import clave_logo
from app.fuentes import lecturas_ocr, nube
from app.runs import bitacora, persistencia

_log = logging.getLogger(__name__)


def _borrar(almacen: Almacen, claves: Iterable[str]) -> int:
    lista = list(claves)
    with ThreadPoolExecutor(8) as hilos:
        list(hilos.map(almacen.borrar, lista))
    return len(lista)


def _borrar_runs(almacen: Almacen, runs: set[str]) -> int:
    claves = [c for c in [*almacen.listar("videos/"), *almacen.listar("runs/")] if c.split("/")[1] in runs]
    fichas = {persistencia.clave_run(r) for r in runs}
    return _borrar(almacen, (c for c in claves if c not in fichas)) + _borrar(almacen, (c for c in claves if c in fichas))


def borrar_pieza(run_id: str) -> int:
    """UF3 · Borra una pieza: sus videos, sus fotos, lo guardado y sus números. Devuelve cuántos archivos eran.

    Las métricas van últimas: si la nube falla antes, la pieza sigue en «Mis piezas» y se puede repetir. El motivo de un
    rechazo se conserva: es una enseñanza para los agentes, no la pieza. Usa la red: desde la API, en un hilo."""
    almacen = crear_almacen()
    for carpeta in (config.VIDEOS_TEMP_DIR, config.VIDEOS_DIR):
        shutil.rmtree(carpeta / run_id, ignore_errors=True)
    ficha = persistencia.clave_run(run_id)
    claves = [*almacen.listar(f"videos/{run_id}/"), *almacen.listar(f"runs/{run_id}/")]
    archivos = _borrar(almacen, (c for c in claves if c != ficha)) + _borrar(almacen, (c for c in claves if c == ficha))
    bitacora.borrar_run(config.METRICAS_ARCHIVO, run_id)
    return archivos


def borrar_rastro(usuario_id: str, en_memoria: set[str]) -> dict[str, int]:
    """Borra todo lo del usuario menos la cuenta. `en_memoria`: sus runs que el servidor tenía abiertos (ya cancelados,
    ver `RegistroRuns.olvidar`). Lanza AlmacenError si la nube falla. Usa la red: desde la API, en un hilo."""
    if not usuario_id or usuario_id == DUENO_LOCAL:
        raise ValueError("Lo que no tiene cuenta no se borra.")
    almacen = crear_almacen()
    todos = {c.split("/")[1] for c in [*almacen.listar("runs/"), *almacen.listar("videos/")]}
    runs = en_memoria | {r for r, dueno in duenos_de(almacen, todos).items() if dueno == usuario_id}
    persistencia.OLVIDADOS.update(runs)
    for run in runs:  # primero el disco: una copia temporal que quedara se volvería a subir (video/archivo.py)
        shutil.rmtree(config.VIDEOS_TEMP_DIR / run, ignore_errors=True)
        if not nube.en_la_nube():
            shutil.rmtree(config.VIDEOS_DIR / run, ignore_errors=True)
    archivos = _borrar_runs(almacen, runs)
    if nube.en_la_nube():
        subidas = nube.borrar_de(usuario_id)
    else:
        subidas = 0
        shutil.rmtree(config.FUENTES_DIR / "usuarios" / usuario_id, ignore_errors=True)
    subidas += memoria_vistas.borrar_de(usuario_id, almacen)  # lo que el crítico recordaba de sus fotos
    subidas += lecturas_ocr.borrar_de(usuario_id, almacen)  # RV3m: lo que el OCR leyó de sus PDF
    registros = sum(bitacora.borrar_de(ruta, usuario_id) for ruta in (config.RECHAZOS_ARCHIVO, config.METRICAS_ARCHIVO))
    for prefijo in (PREFIJO_USO, PREFIJO_AVISOS, PREFIJO_RECUPERAR, PREFIJO_CONFIRMAR):
        almacen.borrar(f"{prefijo}{usuario_id}.json")
    almacen.borrar(clave_logo(usuario_id))
    if runs:  # algo que se estaba subiendo mientras se borraba
        archivos += _borrar_runs(almacen, runs)
    resumen = {"runs": len(runs), "archivos": archivos, "subidas": subidas, "registros": registros}
    _log.info("Cuenta eliminada: %s", resumen)
    return resumen
