"""Agregado de las métricas de los runs para la pestaña «Aprendizaje» (plan M2): dónde erra cada agente y si se repite.

Funciones puras sobre las líneas de `metricas_runs.jsonl` (ver `runs/metricas.py`): nada de LLM ni de red, así el
dashboard muestra números que salen de lo que pasó, igual que el sello. Las lecciones las suma el endpoint.
"""

from collections import Counter, defaultdict
from collections.abc import Iterable, Mapping, Sequence
from typing import Any

from app.runs.metricas import VERSION

Metrica = Mapping[str, Any]

# Cuántos ejemplos (explicaciones del revisor) se muestran por error repetido: alcanza para reconocerlo.
EJEMPLOS_MAX = 3


def _dia(fecha: Any) -> str:
    """La fecha ISO recortada a AAAA-MM-DD (así se comparan los rangos del filtro)."""
    return str(fecha or "")[:10]


def _hallazgos(m: Metrica) -> list[Mapping[str, Any]]:
    h = m.get("hallazgos")
    return [x for x in h if isinstance(x, Mapping)] if isinstance(h, list) else []


def filtrar(
    metricas: Iterable[Metrica], fuente: str | None = None, plantilla: str | None = None,
    agente: str | None = None, desde: str | None = None, hasta: str | None = None,
) -> list[dict]:
    """Los runs que pasan el filtro, del más viejo al más nuevo. `desde`/`hasta` son días AAAA-MM-DD, inclusive.

    Con `agente`, cada run conserva solo los hallazgos de ese agente (el run sigue contando en la tendencia).
    Las líneas de una versión desconocida se ignoran: no se adivina un formato.
    """
    salida = []
    for m in metricas:
        if m.get("version") != VERSION:
            continue
        if fuente and m.get("fuente") != fuente:
            continue
        if plantilla and m.get("plantilla_id") != plantilla:
            continue
        dia = _dia(m.get("fecha"))
        if (desde and dia < desde) or (hasta and dia > hasta):
            continue
        copia = dict(m)
        if agente:
            copia["hallazgos"] = [h for h in _hallazgos(m) if h.get("responsable") == agente]
        salida.append(copia)
    return sorted(salida, key=lambda m: str(m.get("fecha") or ""))


def _operativa(m: Metrica) -> Mapping[str, Any]:
    """Métricas operativas del run (M2.3a); {} en las líneas guardadas antes de medirlas."""
    o = m.get("operativa")
    return o if isinstance(o, Mapping) else {}


def _promedio(valores: list[float]) -> float | None:
    return round(sum(valores) / len(valores), 1) if valores else None


def _decision(m: Metrica) -> str:
    d = m.get("decision")
    return d.get("tipo", "sin_decision") if isinstance(d, Mapping) else "sin_decision"


def agregar(metricas: Sequence[Metrica]) -> dict:
    """Resumen, ranking por agente, errores repetidos, tendencia por run y el detalle de cada hallazgo.

    Espera la salida de `filtrar` (ya ordenada por fecha).
    """
    detalle: list[dict] = []
    for m in metricas:
        for h in _hallazgos(m):
            detalle.append({
                "run_id": m.get("run_id"), "fecha": m.get("fecha"), "fuente": m.get("fuente"),
                "plantilla_id": m.get("plantilla_id"), "slide": h.get("slide"), "responsable": h.get("responsable"),
                "dimension": h.get("dimension"), "gravedad": h.get("gravedad"), "explicacion": h.get("explicacion"),
                "estado": h.get("estado"), "intentos": h.get("intentos", 0),
            })

    corregidos = sum(1 for h in detalle if h["estado"] == "corregido")
    respaldadas = sum(int((m.get("sello") or {}).get("afirmaciones_respaldadas", 0)) for m in metricas)
    totales = sum(int((m.get("sello") or {}).get("afirmaciones_totales", 0)) for m in metricas)
    resumen = {
        "runs": len(metricas),
        "hallazgos": len(detalle),
        "corregidos": corregidos,
        "abiertos": len(detalle) - corregidos,
        # Qué parte de lo que encontró el revisor lo arreglaron los agentes solos (None sin hallazgos: no hay tasa).
        "tasa_correccion": round(corregidos / len(detalle), 3) if detalle else None,
        "citas_descartadas": sum(int(m.get("citas_descartadas", 0)) for m in metricas),
        # Sección de recuperación (M2.3b): ¿la cita estaba en otro fragmento (búsqueda) o en ninguno (LLM)?
        "citas_por_causa": dict(sum((Counter(m.get("citas_por_causa") or {}) for m in metricas), Counter())),
        "afirmaciones_respaldadas": respaldadas,
        "afirmaciones_totales": totales,
        "decisiones": dict(Counter(_decision(m) for m in metricas)),
        "estados_finales": dict(Counter(str(m.get("estado_final")) for m in metricas)),
        # Operativas (sección LLM): promedios solo sobre los runs que las tienen; None si ninguno.
        "runs_medidos": sum(1 for m in metricas if _operativa(m)),
        "tokens_promedio": _promedio([float(_operativa(m)["tokens"]) for m in metricas if "tokens" in _operativa(m)]),
        "seg_promedio_hasta_aprobacion": _promedio([
            float(_operativa(m)["hasta_aprobacion_seg"]) for m in metricas
            if _operativa(m).get("hasta_aprobacion_seg") is not None]),
        "espera_cupo_promedio_seg": _promedio([
            float(_operativa(m)["espera_cupo_seg"]) for m in metricas if "espera_cupo_seg" in _operativa(m)]),
    }

    # Ranking por agente: más hallazgos primero; a igualdad, más abiertos (lo que no supo arreglar).
    por_agente: dict[str, dict] = {}
    for h in detalle:
        a = por_agente.setdefault(h["responsable"] or "desconocido", {
            "agente": h["responsable"] or "desconocido", "hallazgos": 0, "abiertos": 0, "corregidos": 0,
            "por_dimension": Counter(), "por_gravedad": Counter()})
        a["hallazgos"] += 1
        a["corregidos" if h["estado"] == "corregido" else "abiertos"] += 1
        a["por_dimension"][h["dimension"]] += 1
        a["por_gravedad"][h["gravedad"]] += 1
    # Los rechazos de la persona también señalan a un agente, aunque el revisor no lo haya visto.
    rechazos = Counter((m.get("decision") or {}).get("responsable") for m in metricas if _decision(m) == "rechazada")
    ranking = []
    for nombre in set(por_agente) | {r for r in rechazos if r}:
        fila = por_agente.get(nombre) or {"agente": nombre, "hallazgos": 0, "abiertos": 0, "corregidos": 0,
                                          "por_dimension": Counter(), "por_gravedad": Counter()}
        ranking.append({**fila, "por_dimension": dict(fila["por_dimension"]),
                        "por_gravedad": dict(fila["por_gravedad"]), "rechazos": rechazos.get(nombre, 0)})
    ranking.sort(key=lambda f: (-f["hallazgos"], -f["abiertos"], -f["rechazos"], f["agente"]))

    # Error repetido = mismo agente y misma dimensión en DOS o más runs distintos: lo que el agente no aprende.
    grupos: dict[tuple, list[dict]] = defaultdict(list)
    for h in detalle:
        grupos[(h["responsable"], h["dimension"])].append(h)
    repetidos = []
    for (agente, dimension), hs in grupos.items():
        runs = list(dict.fromkeys(h["run_id"] for h in hs))  # en orden de fecha, sin repetir
        if len(runs) < 2:
            continue
        ejemplos = list(dict.fromkeys(h["explicacion"] for h in reversed(hs) if h["explicacion"]))[:EJEMPLOS_MAX]
        repetidos.append({"agente": agente, "dimension": dimension, "runs": len(runs), "veces": len(hs),
                          "abiertos": sum(1 for h in hs if h["estado"] != "corregido"),
                          "primer_run": runs[0], "ultimo_run": runs[-1], "ejemplos": ejemplos})
    repetidos.sort(key=lambda r: (-r["runs"], -r["veces"], str(r["agente"]), str(r["dimension"])))

    tendencia = [{
        "run_id": m.get("run_id"), "fecha": m.get("fecha"), "fuente": m.get("fuente"),
        "plantilla_id": m.get("plantilla_id"), "estado_final": m.get("estado_final"), "decision": _decision(m),
        "hallazgos": len(_hallazgos(m)),
        "abiertos": sum(1 for h in _hallazgos(m) if h.get("estado") != "corregido"),
        "citas_descartadas": int(m.get("citas_descartadas", 0)),
        "citas_por_causa": dict(m.get("citas_por_causa") or {}),
        "afirmaciones_respaldadas": int((m.get("sello") or {}).get("afirmaciones_respaldadas", 0)),
        "afirmaciones_totales": int((m.get("sello") or {}).get("afirmaciones_totales", 0)),
        "tokens": _operativa(m).get("tokens"),
        "hasta_aprobacion_seg": _operativa(m).get("hasta_aprobacion_seg"),
        "espera_cupo_seg": _operativa(m).get("espera_cupo_seg"),
        # None en los runs guardados antes de medirlo: el tablero no inventa un cero.
        "llamadas": _operativa(m).get("llamadas"),
        "respaldo": _operativa(m).get("respaldo"),
        "cortes_diarios": _operativa(m).get("cortes_diarios"),
        "etapas": dict(_operativa(m).get("etapas") or {}),
    } for m in metricas]

    return {"resumen": resumen, "por_agente": ranking, "repetidos": repetidos,
            "tendencia": tendencia, "hallazgos": detalle}


def opciones_de_filtro(metricas: Iterable[Metrica]) -> dict:
    """Valores que existen en el historial, para armar los filtros del dashboard sin opciones vacías."""
    validas = [m for m in metricas if m.get("version") == VERSION]
    return {
        "fuentes": sorted({str(m["fuente"]) for m in validas if m.get("fuente")}),
        "plantillas": sorted({str(m["plantilla_id"]) for m in validas if m.get("plantilla_id")}),
        "agentes": sorted({str(h["responsable"]) for m in validas for h in _hallazgos(m) if h.get("responsable")}),
        "desde": min((_dia(m.get("fecha")) for m in validas if m.get("fecha")), default=None),
        "hasta": max((_dia(m.get("fecha")) for m in validas if m.get("fecha")), default=None),
    }
