"""SD1f · «Mis carruseles»: la lista de carruseles de una persona, del más nuevo al más viejo.

Une dos fuentes, por código: las métricas guardadas al cerrar cada run (los terminados, con su respaldo) y las
ejecuciones en memoria que no guardaron métricas (generándose, esperando la decisión o fallidas). Un run que está en las dos
se toma de las métricas, que ya tienen el resultado final.
"""

from collections.abc import Iterable, Mapping
from typing import Any

TOPE = 50  # la lista no crece sin fin: los más viejos siguen abriéndose desde su enlace


def _de_metricas(m: Mapping[str, Any]) -> dict:
    sello = m.get("sello") if isinstance(m.get("sello"), Mapping) else {}
    return {
        "run_id": m.get("run_id"),
        "fecha": m.get("fecha"),
        "fuente": m.get("fuente") or "",
        "plantilla_id": m.get("plantilla_id") or "",
        "estado": m.get("estado_final") or "terminado",
        "respaldadas": sello.get("afirmaciones_respaldadas"),
        "totales": sello.get("afirmaciones_totales"),
    }


def _de_ejecucion(e: Any) -> dict:
    fuente = (getattr(e, "entrada", None) or {}).get("fuente") or {}
    resolucion = getattr(e, "resolucion", None)
    estado = getattr(getattr(e, "estado", None), "value", "")
    if estado == "en_curso" and getattr(e, "esperando_decision", False):
        estado = "esperando_decision"
    return {
        "run_id": e.run_id,
        "fecha": getattr(e, "creado", None),
        "fuente": str(fuente.get("referencia", "")),
        "plantilla_id": getattr(resolucion, "plantilla_id", "") or "",
        "estado": estado,
        "respaldadas": None,
        "totales": None,
    }


def listar(metricas: Iterable[Mapping[str, Any]], vivas: Iterable[Any], tope: int = TOPE) -> list[dict]:
    """`metricas` y `vivas` ya filtradas por dueño. `vivas` = ejecuciones en memoria (las terminadas ya están en
    las métricas; de memoria entran las abiertas y las fallidas)."""
    filas: dict[str, dict] = {}
    for m in metricas:
        if m.get("run_id"):
            filas[m["run_id"]] = _de_metricas(m)
    for e in vivas:
        if e.run_id not in filas and getattr(getattr(e, "estado", None), "value", "") in ("en_curso", "fallida"):
            filas[e.run_id] = _de_ejecucion(e)
    return sorted(filas.values(), key=lambda f: f["fecha"] or "", reverse=True)[:tope]
