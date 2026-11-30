"""lecciones.py — Aprendizaje a partir de rechazos y excepciones (plan A6).

Convierte las decisiones que una persona tomó contra los agentes (registradas en
`datos/rechazos.jsonl`, ver `runs/rechazos.py`) en LECCIONES cortas, una por agente
responsable. El flujo:

    rechazos.jsonl → destilar() → lecciones candidatas → una persona APRUEBA pocas
                   → lecciones.json → bloque_prompt() al final del mensaje de usuario

Principios (plan A6):
- Solo viajan al modelo las lecciones que una persona aprobó (`estado == "aprobada"`).
- Pocas por agente (tope `LECCIONES_MAX_POR_AGENTE`, se empieza en 5): no ahogar la señal.
- Van en la parte VARIABLE del prompt (el mensaje de usuario), NUNCA en el `system`: el
  caché por prefijo de Groq exige que el prefijo no cambie (ver `agentes/comun.py`).
- La destilación es por código, sin LLM y sin red: la lección candidata es un borrador que
  la persona pule al aprobar. Lo comprobable (una frase prohibida, un límite) debería pasar
  a regla de código determinista; eso es A6.3.
"""

from __future__ import annotations

import json
import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

# Agentes que un rechazo puede señalar (mismo conjunto que `runs/aprobacion.RESPONSABLES`).
AGENTES = ("estratega", "redactor", "director_arte", "revisor")
# Largo máximo del texto de una lección: entra entera en el prompt sin inflarlo.
TEXTO_MAX = 200
ESTADOS = ("candidata", "aprobada", "descartada")


@dataclass(frozen=True)
class Leccion:
    """Una lección corta para un agente, nacida de una decisión humana contra él."""

    agente: str  # uno de AGENTES
    texto: str  # instrucción breve, en el idioma de la persona
    origen: str  # run_id de donde salió
    fecha: str  # ISO del registro de origen
    estado: str = "candidata"  # candidata | aprobada | descartada


def _norm(texto: str) -> str:
    """Clave para comparar lecciones: sin espacios de más y sin distinguir mayúsculas."""
    return re.sub(r"\s+", " ", texto).strip().casefold()


def _recortar(texto: str) -> str:
    """Colapsa espacios y recorta a TEXTO_MAX sin cortar una palabra por la mitad."""
    limpio = re.sub(r"\s+", " ", texto).strip()
    if len(limpio) <= TEXTO_MAX:
        return limpio
    cortado = limpio[:TEXTO_MAX].rsplit(" ", 1)[0]
    return (cortado or limpio[:TEXTO_MAX]).rstrip(" ,.;:") + "…"


def destilar(registro: Mapping[str, Any]) -> Leccion | None:
    """Convierte una línea de `rechazos.jsonl` en una lección candidata, o None si no se puede atribuir.

    - Un "rechazo" culpa al `responsable` que indicó la persona; sin responsable no se sabe a qué
      agente enseñarle, así que se descarta (la decisión igual quedó guardada en el jsonl).
    - Una "excepcion" (aprobó con el semáforo en rojo) enseña al REVISOR: marcó en rojo algo que una
      persona dio por bueno. Si además señaló otro responsable, se respeta.
    """
    motivo = str(registro.get("motivo") or "").strip()
    if not motivo:
        return None
    tipo = registro.get("tipo", "rechazo")
    responsable = registro.get("responsable")
    if responsable not in AGENTES:
        responsable = "revisor" if tipo == "excepcion" else None
    if responsable is None:
        return None
    esperado = str(registro.get("esperado") or "").strip()
    texto = f"{motivo} → se esperaba: {esperado}" if esperado else motivo
    return Leccion(
        agente=responsable,
        texto=_recortar(texto),
        origen=str(registro.get("run_id") or ""),
        fecha=str(registro.get("fecha") or ""),
    )


def candidatas(registros: Iterable[Mapping[str, Any]]) -> list[Leccion]:
    """Lecciones candidatas de una tanda de registros, sin repetir (misma agente+texto)."""
    vistas: set[tuple[str, str]] = set()
    salida: list[Leccion] = []
    for reg in registros:
        lec = destilar(reg)
        if lec is None:
            continue
        clave = (lec.agente, _norm(lec.texto))
        if clave in vistas:
            continue
        vistas.add(clave)
        salida.append(lec)
    return salida


def aprobadas_de(lecciones: Sequence[Leccion], agente: str, tope: int) -> list[str]:
    """Textos de las lecciones aprobadas de un agente, de la más nueva a la más vieja, hasta `tope`."""
    aprobadas = [lec for lec in lecciones if lec.agente == agente and lec.estado == "aprobada"]
    aprobadas.sort(key=lambda lec: lec.fecha, reverse=True)
    return [lec.texto for lec in aprobadas[: max(0, tope)]]


def bloque_prompt(textos: Sequence[str]) -> str:
    """Bloque para pegar al FINAL del mensaje de usuario (parte variable), o "" si no hay lecciones.

    No se pone en el `system` para no romper el caché por prefijo de Groq.
    """
    if not textos:
        return ""
    puntos = "\n".join(f"- {t}" for t in textos)
    return (
        "\nLecciones de decisiones anteriores de una persona (evitá repetir estos errores, "
        "sin dejar de cumplir todo lo anterior):\n" + puntos
    )


def bloques_por_agente(ruta: Path, tope: int) -> dict[str, str]:
    """Bloque de prompt por agente, listo para pegar al final del user; "" si el agente no tiene aprobadas.

    Lee una vez el archivo; si no existe o no hay lecciones aprobadas, todos los bloques quedan vacíos
    y el prompt no cambia (ni el caché). Pensado para llamarse una vez por run en el orquestador.
    """
    lecs = cargar(ruta)
    return {agente: bloque_prompt(aprobadas_de(lecs, agente, tope)) for agente in AGENTES}


def cargar(ruta: Path) -> list[Leccion]:
    """Lee `lecciones.json` (una lista JSON); [] si no existe. Ignora entradas malformadas."""
    if not ruta.is_file():
        return []
    datos = json.loads(ruta.read_text(encoding="utf-8"))
    salida: list[Leccion] = []
    for d in datos if isinstance(datos, list) else []:
        if not isinstance(d, Mapping) or d.get("agente") not in AGENTES:
            continue
        salida.append(
            Leccion(
                agente=d["agente"],
                texto=str(d.get("texto") or ""),
                origen=str(d.get("origen") or ""),
                fecha=str(d.get("fecha") or ""),
                estado=d["estado"] if d.get("estado") in ESTADOS else "candidata",
            )
        )
    return salida


def guardar(ruta: Path, lecciones: Sequence[Leccion]) -> None:
    """Reescribe `lecciones.json` con la lista completa (crea la carpeta si falta)."""
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(
        json.dumps([asdict(lec) for lec in lecciones], ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
