"""Métricas de un run para la pestaña «Aprendizaje» (plan M1): dónde erró cada agente y qué se corrigió.

Igual que el sello, se calcula POR CÓDIGO a partir de los eventos emitidos, nunca del LLM. Se guarda una línea
JSON por run al cerrarlo, porque los runs viven en memoria y sin esto no habría historial para comparar.
El archivo puede tener texto de fuentes privadas (explicaciones del revisor): queda en el almacén (`bitacora`), nunca en Git.
"""

from collections import Counter
from collections.abc import Mapping, Sequence
from datetime import datetime
from pathlib import Path
from typing import Any

from app.agentes.revisor_fidelidad import MOTIVO_CITA_FUERA, MOTIVO_CITA_NO_LITERAL
from app.runs.rechazos import guardar_rechazo, leer_rechazos
from app.runs.sello import calcular_sello, hallazgos_abiertos, verificaciones_vigentes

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


def _causa(motivo: Any) -> str:
    """Por qué se descartó una cita (M2.3b), leído del comienzo del motivo que escribe el código del revisor."""
    texto = str(motivo or "")
    if texto.startswith(MOTIVO_CITA_FUERA):
        return "recuperacion"  # estaba en la fuente, pero no en los fragmentos asignados al slide
    if texto.startswith(MOTIVO_CITA_NO_LITERAL):
        return "llm"  # el modelo citó algo que no está en la fuente
    return "otra"  # p. ej. el modelo no dio un veredicto válido


def armar_metricas(
    run_id: str, fuente: str, plantilla_id: str, eventos: Sequence[Mapping[str, Any]], estado_final: str,
    reverificaciones: int = 0, operativa: Mapping[str, Any] | None = None,
) -> dict:
    """Resumen del run: hallazgos por agente/dimensión/gravedad, cómo terminó cada uno y los veredictos finales.

    `operativa` (M2.3a): tokens, llamadas, espera de cupo y tiempos por tipo de etapa; None si no se midió.
    """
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
            # La frase juzgada (A3c-1): sin ella no se distingue un rechazo injusto de un eslogan inventado.
            "evidencia": p.get("evidencia"),
            "intentos": intentos[hid],
            # abierto = el ciclo no lo resolvió; corregido = lo resolvió el agente responsable
            "estado": "abierto" if hid in abiertos else "corregido",
        })

    # Último veredicto de cada afirmación (mismo criterio que el sello): no_verificada = cita no literal descartada.
    ultimo: dict[tuple[Any, Any], Mapping[str, Any]] = {}
    for e in eventos:
        if e.get("tipo") == "verificacion_fidelidad":
            p = _payload(e)
            ultimo[(e.get("slide"), p.get("afirmacion_id"))] = p
    veredictos = Counter(p.get("veredicto") for p in ultimo.values() if p.get("veredicto"))
    causas = Counter(_causa(p.get("motivo")) for p in ultimo.values() if p.get("veredicto") == "no_verificada")

    # Alertas de la segunda opinión (asesor): frases que el revisor dejó pasar. Alimentan lecciones (M3.6).
    alertas_asesor = [
        {"slide": a.get("slide"), "explicacion": a.get("explicacion"), "sugerencia": a.get("sugerencia")}
        for e in eventos if e.get("tipo") == "asesoria"
        for a in (_payload(e).get("alertas") or []) if isinstance(a, Mapping)
    ]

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
        "sello": calcular_sello(verificaciones_vigentes(eventos)),
        "hallazgos_total": len(hallazgos),
        "hallazgos_abiertos": sum(1 for h in hallazgos if h["estado"] == "abierto"),
        "por_responsable": contar("responsable"),
        "por_dimension": contar("dimension"),
        "por_gravedad": contar("gravedad"),
        "veredictos": dict(veredictos),
        "citas_descartadas": veredictos.get("no_verificada", 0),
        "citas_por_causa": dict(causas),  # M2.3b: recuperacion / llm / otra
        "intentos_correccion": sum(intentos.values()),
        "reverificaciones": reverificaciones,
        "operativa": dict(operativa) if operativa is not None else None,
        "hallazgos": hallazgos,
        "alertas_asesor": alertas_asesor,
    }


def guardar_metricas(ruta: Path, metricas: Mapping[str, Any]) -> None:
    """Agrega las métricas del run (en disco o en la nube, ver `bitacora`)."""
    guardar_rechazo(ruta, metricas)


def leer_metricas(ruta: Path) -> list[dict]:
    """Lee las métricas guardadas, una por run; [] si no hay."""
    return leer_rechazos(ruta)
