"""Métricas de un run para la pestaña «Aprendizaje» (plan M1): dónde erró cada agente y qué se corrigió.

Igual que el sello, se calcula POR CÓDIGO a partir de los eventos emitidos, nunca del LLM. Se guarda una línea
JSON por run al cerrarlo, porque los runs viven en memoria y sin esto no habría historial para comparar.
El archivo puede tener texto de fuentes privadas (explicaciones del revisor): queda en la máquina y fuera de Git.
"""

from collections import Counter
from collections.abc import Mapping, Sequence
from datetime import datetime
from pathlib import Path
from typing import Any

from app.runs.rechazos import guardar_rechazo, leer_rechazos
from app.runs.sello import calcular_sello, hallazgos_abiertos

# Versión del formato de la línea: si cambia, el agregador (M2) sabe cómo leer las viejas.
VERSION = 1


def _payload(evento: Mapping[str, Any]) -> Mapping[str, Any]:
    payload = evento.get("payload")
    return payload if isinstance(payload, Mapping) else {}


def _decision(eventos: Sequence[Mapping[str, Any]]) -> dict | None:
    """La decisión de la persona: aprobada, excepción (aprobó en rojo) o rechazada. None si nadie decidió."""
    for evento in reversed(eventos):
        tipo, p = evento.get("tipo"), _payload(evento)
        if tipo == "rechazada":
            return {"tipo": "rechazada", "responsable": p.get("responsable"), "slide": evento.get("slide")}
        if tipo == "aprobada":
            excepcion = p.get("excepcion")
            if isinstance(excepcion, Mapping):
                return {"tipo": "excepcion", "slides_en_rojo": list(excepcion.get("slides_en_rojo", []))}
            return {"tipo": "aprobada"}
    return None


def armar_metricas(
    run_id: str, fuente: str, plantilla_id: str, eventos: Sequence[Mapping[str, Any]], estado_final: str,
    reverificaciones: int = 0,
) -> dict:
    """Resumen del run: hallazgos por agente/dimensión/gravedad, cómo terminó cada uno y los veredictos finales."""
    abiertos = hallazgos_abiertos(eventos)
    # Último resultado de corrección por hallazgo y cuántas veces se intentó corregir.
    resultado: dict[str, str] = {}
    intentos: Counter[str] = Counter()
    for e in eventos:
        if e.get("tipo") == "hallazgo_corregido":
            p = _payload(e)
            resultado[p.get("hallazgo_id")] = p.get("resultado")
            intentos[p.get("hallazgo_id")] += 1

    hallazgos = []
    for e in eventos:
        if e.get("tipo") != "hallazgo_abierto":
            continue
        p = _payload(e)
        hid = p.get("hallazgo_id")
        hallazgos.append({
            "hallazgo_id": hid,
            "slide": e.get("slide"),
            "responsable": p.get("responsable"),
            "dimension": p.get("dimension"),
            "gravedad": p.get("gravedad"),
            "explicacion": p.get("explicacion"),
            "intentos": intentos[hid],
            # abierto = el ciclo no lo resolvió; corregido = lo resolvió el agente responsable
            "estado": "abierto" if hid in abiertos else "corregido",
        })

    # Último veredicto de cada afirmación (mismo criterio que el sello): no_verificada = cita no literal descartada.
    ultimo: dict[tuple[Any, Any], Any] = {}
    for e in eventos:
        if e.get("tipo") == "verificacion_fidelidad":
            p = _payload(e)
            ultimo[(e.get("slide"), p.get("afirmacion_id"))] = p.get("veredicto")
    veredictos = Counter(v for v in ultimo.values() if v)

    def contar(clave: str) -> dict[str, int]:
        return dict(Counter(h[clave] for h in hallazgos if h[clave]))

    return {
        "version": VERSION,
        "fecha": datetime.now().astimezone().isoformat(timespec="seconds"),
        "run_id": run_id,
        "fuente": fuente,
        "plantilla_id": plantilla_id,
        "estado_final": estado_final,
        "decision": _decision(eventos),
        "sello": calcular_sello(eventos),
        "hallazgos_total": len(hallazgos),
        "hallazgos_abiertos": sum(1 for h in hallazgos if h["estado"] == "abierto"),
        "por_responsable": contar("responsable"),
        "por_dimension": contar("dimension"),
        "por_gravedad": contar("gravedad"),
        "veredictos": dict(veredictos),
        "citas_descartadas": veredictos.get("no_verificada", 0),
        "intentos_correccion": sum(intentos.values()),
        "reverificaciones": reverificaciones,
        "hallazgos": hallazgos,
    }


def guardar_metricas(ruta: Path, metricas: Mapping[str, Any]) -> None:
    """Agrega las métricas del run como una línea al final del `.jsonl` (lo crea si no existe)."""
    guardar_rechazo(ruta, metricas)


def leer_metricas(ruta: Path) -> list[dict]:
    """Lee las métricas guardadas, una por run; [] si no hay archivo. Salta líneas rotas."""
    return leer_rechazos(ruta)
