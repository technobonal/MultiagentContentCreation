"""reanudacion.py — Volver a armar lo que necesitan el revisor y el corrector de un run reanudado tras un reinicio.

Un run que esperaba la decisión vuelve del almacén con sus eventos, pero el material de los agentes vivía en memoria.
Casi todo se rearma desde lo guardado:
- el plan del estratega (ángulo, tono y fragmentos de cada slide) se guarda aparte (`Ejecucion.material`), porque no
  viaja en `brief_emitido`;
- los textos vigentes de cada slide salen de los eventos (último `texto_propuesto` de cada campo y, encima, `editada`);
- la fuente se vuelve a cargar, y solo vale si su huella es IDÉNTICA a la de `fuente_indexada`: si cambió, las citas
  apuntarían a otro texto y no se re-verifica (invariante de fidelidad).
Funciones puras: el orquestador hace la carga y arma los agentes.
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from app.agentes.estratega import Brief
from app.agentes.redactor import TextoSlide


def material_de(brief: Brief) -> dict:
    """Lo que se guarda del plan del estratega (JSON: las claves de los slides van como texto)."""
    return {
        "angulo": brief.angulo,
        "tono": brief.tono,
        "fragmentos_por_slide": {str(n): list(indices) for n, indices in brief.fragmentos_por_slide.items()},
    }


def brief_desde(material: Mapping[str, Any] | None) -> Brief | None:
    """El brief rearmado desde lo guardado, o None si no hay material o está incompleto."""
    try:
        fragmentos = {int(n): tuple(int(i) for i in idx) for n, idx in material["fragmentos_por_slide"].items()}
        return Brief(str(material["angulo"]), str(material["tono"]), fragmentos, modelo="", fallback=False)
    except (TypeError, KeyError, ValueError, AttributeError):
        return None


def huella_indexada(eventos: Sequence[Mapping[str, Any]]) -> str | None:
    """El sha256 de la fuente con la que se escribió el run (evento `fuente_indexada`)."""
    for e in eventos:
        if e.get("tipo") == "fuente_indexada":
            return (e.get("payload") or {}).get("sha256")
    return None


def textos_del_redactor(eventos: Sequence[Mapping[str, Any]]) -> dict[int, TextoSlide]:
    """El texto vigente de cada slide como lo ve el corrector: el último `texto_propuesto` de cada campo y, si la
    persona lo editó, su `editada`. Sin hechos ubicados (el revisor los vuelve a buscar en la fuente)."""
    campos: dict[int, dict[str, str]] = {}
    for e in eventos:
        slide, p = e.get("slide"), e.get("payload") or {}
        if not isinstance(slide, int):
            continue
        if e.get("tipo") == "texto_propuesto":
            campos.setdefault(slide, {})[p["campo"]] = p["texto"]
        elif e.get("tipo") == "editada" and slide in campos:
            campos[slide][p["campo"]] = p["texto_despues"]
    return {n: TextoSlide(n, c, (), modelo="", fallback=False) for n, c in campos.items()}
