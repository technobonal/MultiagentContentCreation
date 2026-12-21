"""SD2 · «Almacenamiento OCI»: cuánto ocupa la plataforma, por tipo de dato, por usuario y por día (solo para el dueño).

Los tamaños salen del listado del almacén, sin descargar objetos. Quién hizo cada run sale de sus métricas; si el run no
llegó a tenerlas, de su `run.json`, que se lee una sola vez porque el dueño de un run no cambia.
Las fuentes y fotos que suben los usuarios todavía están en el disco (P2c-2): se informan aparte y no suman a la nube.
"""
from __future__ import annotations

import json
import threading
import time
from collections import defaultdict
from collections.abc import Iterable
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from app import config
from app.almacen import Almacen, Objeto, crear_almacen
from app.almacen.consumo_oci import medir_consumo
from app.cuentas import DUENO_LOCAL, Cuentas, puede_ver
from app.runs.metricas import leer_metricas

DIAS = 30
TIPOS = ("videos", "fotos", "runs", "aprendizaje", "cuentas", "otros")
_MEMORIA_SEG = 60.0
_candado = threading.Lock()
_memoria: tuple[float, dict] | None = None
_duenos: dict[str, str] = {}


def tipo_de(clave: str) -> str:
    partes = clave.split("/")
    if partes[0] == "runs":
        return "fotos" if len(partes) > 3 and partes[2] == "imagenes" else "runs"
    return partes[0] if partes[0] in TIPOS else "otros"


def _run_de(clave: str) -> str | None:
    partes = clave.split("/")
    return partes[1] if partes[0] in ("runs", "videos") and len(partes) > 2 else None


def _archivos(carpeta: Path, prefijo: str) -> list[Objeto]:
    if not carpeta.is_dir():
        return []
    salida = []
    for p in carpeta.rglob("*"):
        if p.is_file() and not p.name.startswith("."):
            dato = p.stat()
            salida.append(Objeto(prefijo + p.relative_to(carpeta).as_posix(), dato.st_size,
                                 datetime.fromtimestamp(dato.st_mtime, timezone.utc)))
    return salida


def _dueno_guardado(almacen: Almacen, run_id: str) -> str:
    try:
        return json.loads(almacen.leer(f"runs/{run_id}/run.json") or b"{}").get("dueno") or DUENO_LOCAL
    except (ValueError, AttributeError):
        return DUENO_LOCAL


def _duenos_de(almacen: Almacen, runs: set[str]) -> dict[str, str]:
    if runs - _duenos.keys():
        _duenos.update({m["run_id"]: m.get("dueno") or DUENO_LOCAL
                        for m in leer_metricas(config.METRICAS_ARCHIVO) if m.get("run_id")})
        faltan = sorted(runs - _duenos.keys())
        with ThreadPoolExecutor(8) as hilos:
            _duenos.update(zip(faltan, hilos.map(lambda r: _dueno_guardado(almacen, r), faltan)))
    return _duenos


def _total(objetos: Iterable[Objeto]) -> dict:
    lista = list(objetos)
    return {"bytes": sum(o.bytes for o in lista), "archivos": len(lista)}


def calcular(almacen: Almacen, ahora: datetime, consumo: dict | None = None) -> dict:
    """`consumo`: lo que informa OCI de toda la cuenta (`medir_consumo`); None si no se pudo leer."""
    objetos, ajenos = almacen.inventario()
    if consumo:  # los demás buckets de la cuenta gastan del mismo límite
        ajenos = {c: ajenos[c] + consumo["otros_buckets"][c] for c in ajenos}
    if config.ALMACEN != "oci":  # en modo local los videos tienen su propia carpeta
        objetos = [*objetos, *_archivos(config.VIDEOS_DIR, "videos/")]

    por_tipo: dict[str, list[Objeto]] = defaultdict(list)
    for o in objetos:
        por_tipo[tipo_de(o.clave)].append(o)

    hoy = ahora.astimezone(timezone.utc).date()
    dias = {(hoy - timedelta(days=n)).isoformat(): {"bytes": 0, "archivos": 0} for n in reversed(range(DIAS))}
    for o in objetos:
        if (dia := dias.get(o.fecha.astimezone(timezone.utc).date().isoformat())) is not None:
            dia["bytes"] += o.bytes
            dia["archivos"] += 1

    usuarios = Cuentas(almacen).todos()
    runs = {r for o in objetos if (r := _run_de(o.clave))}
    duenos = _duenos_de(almacen, runs)
    # Lo anterior a las cuentas («local») es del dueño legado: la misma regla que usa el acceso.
    legado = next((u.id for u in usuarios if puede_ver(DUENO_LOCAL, u)), None)
    vivos = {u.id for u in usuarios}
    uso: dict[str | None, dict[str, int]] = defaultdict(lambda: {"videos": 0, "fotos": 0, "runs": 0})
    for o in objetos:
        if run := _run_de(o.clave):
            dueno = duenos.get(run, DUENO_LOCAL)
            dueno = legado if dueno == DUENO_LOCAL else dueno
            uso[dueno if dueno in vivos else None][tipo_de(o.clave)] += o.bytes
    filas = [{"nombre": u.nombre, "email": u.email, **uso[u.id], "bytes": sum(uso[u.id].values())} for u in usuarios]
    filas.sort(key=lambda f: (-f["bytes"], f["email"]))

    videos = [o for o in por_tipo["videos"] if o.clave.endswith(".mp4")]
    desde = (ahora - timedelta(days=DIAS)).timestamp()
    return {
        "lugar": config.ALMACEN,
        "medido": ahora.isoformat(),
        "limite_bytes": int(config.OCI_LIMITE_GB * 1024**3),
        "total": _total(objetos),
        "otros_proyectos": ajenos,
        "pedidos": consumo and consumo["pedidos"],
        "tipos": [{"tipo": t, **_total(por_tipo[t])} for t in TIPOS if t != "otros" or por_tipo[t]],
        "videos": {"cantidad": len(videos), "bytes_medio": sum(o.bytes for o in videos) // len(videos) if videos else 0,
                   "vencen_dias": config.VIDEOS_DIAS if config.ALMACEN == "oci" else 0},
        "dias": [{"dia": d, **v} for d, v in dias.items()],
        "usuarios": {"total": len(usuarios), "nuevos": sum(u.creado >= desde for u in usuarios), "filas": filas[:10],
                     "sin_cuenta_bytes": sum(uso[None].values()) if None in uso else 0},
        "en_disco": _total(_archivos(config.FUENTES_DIR, "")),
    }


def medir(refrescar: bool = False) -> dict:
    """El informe, con memoria de un minuto: recorrer el bucket en cada clic gastaría pedidos a la nube."""
    global _memoria
    with _candado:  # dos pedidos a la vez hacen un solo recorrido
        if refrescar or _memoria is None or _memoria[0] <= time.monotonic():
            ahora = datetime.now(timezone.utc)
            consumo = medir_consumo(ahora) if config.ALMACEN == "oci" else None
            _memoria = (time.monotonic() + _MEMORIA_SEG, calcular(crear_almacen(), ahora, consumo))
        return _memoria[1]
