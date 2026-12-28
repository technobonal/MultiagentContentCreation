"""persistencia.py — P2a · Guardar un run en el almacén y recuperarlo después de un reinicio.

Un run es un objeto `runs/<run_id>/run.json` (entrada, origen, estado, fallo, eventos y el tipo de cada imagen) más
una imagen por objeto (`runs/<run_id>/imagenes/<referencia>`). Se guarda cuando el run espera la decisión de una
persona y cuando termina, y al apagar el servidor (lo que siga abierto).

Un run recuperado es de SOLO LECTURA: se puede mirar, revisar su informe y descargarlo. Uno que quedó abierto vuelve
como interrumpido (su orquestador no sobrevive al reinicio), salvo el que esperaba la aprobación: se reanuda para que la
persona apruebe, edite o rechace (`registro.esperaba_aprobacion`; para eso se guarda también la resolución).
"""
from __future__ import annotations

import json
import logging
from concurrent.futures import ThreadPoolExecutor

from app.almacen import Almacen, AlmacenError

log = logging.getLogger(__name__)

VERSION = 1
# Runs de cuentas eliminadas: lo que todavía estuviera trabajando en ellos ya no puede guardar nada.
OLVIDADOS: set[str] = set()
MOTIVO_INTERRUMPIDO = (
    "El servidor se reinició mientras este carrusel seguía abierto: se ve como quedó, pero ya no se puede aprobar "
    "ni corregir. Genera uno nuevo para seguir."
)


def clave_run(run_id: str) -> str:
    return f"runs/{run_id}/run.json"


def clave_imagen(run_id: str, referencia: str) -> str:
    return f"runs/{run_id}/imagenes/{referencia}"


def serializar(run_id: str, entrada: dict, origen: str, estado: str, fallo: dict | None, eventos: list[dict],
               imagenes: dict[str, str], resolucion: dict | None = None, dueno: str = "local",
               ajustes: dict | None = None, material: dict | None = None, rondas_reverif: int = 0) -> bytes:
    """El run.json. Se arma en el hilo del servidor (copia fiel de ese momento); la escritura va en otro hilo.
    `dueno` (SD1c): el id del usuario que lo creó; los guardados antes de las cuentas no lo tienen («local»).
    `ajustes`: retoques de diseño hechos con el carrusel ya terminado (`runs/ajustes.py`), aparte de los eventos.
    `material` y `rondas_reverif`: lo que hace falta para seguir re-verificando después de un reinicio (el plan del
    estratega, que no viaja en los eventos, y cuántas re-verificaciones ya se usaron)."""
    return json.dumps({
        "version": VERSION, "run_id": run_id, "entrada": entrada, "origen": origen, "estado": estado,
        "fallo": fallo, "eventos": eventos, "imagenes": imagenes, "resolucion": resolucion, "dueno": dueno,
        "ajustes": ajustes or {}, "material": material, "rondas_reverif": rondas_reverif,
    }, ensure_ascii=False).encode("utf-8")


def guardar(almacen: Almacen, run_id: str, run_json: bytes, imagenes_nuevas: dict[str, tuple[bytes, str]]) -> None:
    """Escribe primero las imágenes nuevas y después el run.json (que las nombra): nunca apunta a una que falta."""
    if run_id in OLVIDADOS:
        return
    for referencia, (datos, mime) in imagenes_nuevas.items():
        almacen.guardar(clave_imagen(run_id, referencia), datos, mime)
    almacen.guardar(clave_run(run_id), run_json, "application/json")


def leer(almacen: Almacen, run_id: str) -> dict | None:
    """El run guardado con sus imágenes ({referencia: (bytes, mime)} en `imagenes_datos`), o None si no existe."""
    try:
        crudo = almacen.leer(clave_run(run_id))
    except ValueError:  # un run_id que no puede ser clave: no existe
        return None
    if crudo is None:
        return None
    try:
        datos = json.loads(crudo)
    except json.JSONDecodeError:
        log.warning("El run guardado %s está dañado: no se recupera.", run_id)
        return None
    if datos.get("version") != VERSION or datos.get("run_id") != run_id:
        return None
    tipos = datos.get("imagenes") or {}

    def bajar(referencia: str) -> bytes | None:
        try:
            return almacen.leer(clave_imagen(run_id, referencia))
        except (AlmacenError, ValueError):
            return None

    # Todas a la vez: de a una, abrir una pieza de la nube esperaba la suma de sus fotos.
    with ThreadPoolExecutor(max_workers=8) as grupo:
        contenidos = list(grupo.map(bajar, tipos))
    datos["imagenes_datos"] = {r: (c, tipos[r]) for r, c in zip(tipos, contenidos) if c is not None}
    return datos
