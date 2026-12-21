"""«Usuarios» (solo el administrador): cuántas personas hay, cómo crece y quién usa la plataforma de verdad.

Solo lee lo que ya está guardado (las cuentas y las métricas de cada pieza terminada). Una cuenta eliminada no deja
rastro: tampoco cuenta en las semanas anteriores.
"""
from __future__ import annotations

import time
from collections import defaultdict
from datetime import datetime, timedelta

from app import config
from app.almacen import crear_almacen
from app.cuentas import DUENO_LOCAL, Cuentas, puede_ver
from app.runs.metricas import leer_metricas

SEMANAS = 12
_DIA = 24 * 3600


def resumen_usuarios(ahora: float | None = None) -> dict:
    ahora = time.time() if ahora is None else ahora
    usuarios = Cuentas(crear_almacen()).todos()

    fechas: dict[str, list[str]] = defaultdict(list)  # dueño -> cuándo terminó cada pieza (ISO)
    for m in leer_metricas(config.METRICAS_ARCHIVO):
        fechas[m.get("dueno") or DUENO_LOCAL].append(str(m.get("fecha") or ""))

    filas = []
    for u in usuarios:
        piezas = [*fechas.get(u.id, []), *(fechas.get(DUENO_LOCAL, []) if puede_ver(DUENO_LOCAL, u) else [])]
        filas.append({"nombre": u.nombre, "email": u.email, "creado": u.creado, "verificado": u.verificado, "plan": u.plan,
                      "piezas": len(piezas), "ultima": max(filter(None, (_momento(f) for f in piezas)), default=None)})
    filas.sort(key=lambda f: f["creado"], reverse=True)

    def nuevos(dias: int) -> int:
        return sum(u.creado > ahora - dias * _DIA for u in usuarios)

    hoy = datetime.fromtimestamp(ahora).replace(hour=0, minute=0, second=0, microsecond=0)
    lunes = hoy - timedelta(days=hoy.weekday())
    semanas = []
    for n in range(SEMANAS - 1, -1, -1):
        desde, hasta = (lunes - timedelta(weeks=n)).timestamp(), (lunes - timedelta(weeks=n - 1)).timestamp()
        semanas.append({"desde": datetime.fromtimestamp(desde).date().isoformat(),
                        "nuevos": sum(desde <= u.creado < hasta for u in usuarios),
                        "total": sum(u.creado < hasta for u in usuarios)})
    return {
        "total": len(usuarios), "nuevos_7": nuevos(7), "nuevos_30": nuevos(30),
        "sin_confirmar": sum(not u.verificado for u in usuarios),
        "activos_30": sum((f["ultima"] or 0) > ahora - 30 * _DIA for f in filas),
        "semanas": semanas, "filas": filas,
    }


def _momento(iso: str) -> float | None:
    try:
        return datetime.fromisoformat(iso).timestamp()
    except ValueError:
        return None
