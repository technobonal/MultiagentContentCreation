"""ajustes.py — Ajustes de diseño de un carrusel ya terminado: el efecto de las letras grandes y la paleta de colores.

Un carrusel aprobado se puede retocar sin volver a generarlo: cambiar el efecto o la paleta (una de las que el diseño ya
trae, pensadas para que se lean bien) no toca ningún texto ni cita, así que el semáforo y el sello siguen valiendo.
El ajuste NO es un evento (los eventos de un run cerrado no se tocan): se guarda aparte, junto al run (`run.json` →
`ajustes`), y el lienzo y la exportación lo aplican sobre lo que eligió el run.
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from app.render.exportar import ESTADOS_EXPORTABLES, estado_final

SIN_EFECTO = "ninguno"


class AjusteInvalido(ValueError):
    """El pedido de ajuste no vale; `motivos` explica por qué (para la respuesta 409/422)."""

    def __init__(self, motivos: list[str], codigo: int = 422):
        super().__init__("; ".join(motivos))
        self.motivos = motivos
        self.codigo = codigo


def _plantilla_del_run(eventos: Sequence[Mapping[str, Any]]) -> str | None:
    for evento in reversed(eventos):
        if evento.get("tipo") == "plantilla_elegida":
            return (evento.get("payload") or {}).get("plantilla_id")
    return None


def validar_ajustes(cuerpo: Any, eventos: Sequence[Mapping[str, Any]], fichas: Mapping[str, Mapping]) -> dict:
    """Los ajustes limpios a guardar (solo los que llegan). La paleta se guarda con sus reemplazos de color, así el
    lienzo y la exportación no necesitan la ficha. 409 si el carrusel no terminó aprobado; 422 si el pedido no vale."""
    final = estado_final(eventos)
    if final not in ESTADOS_EXPORTABLES:
        raise AjusteInvalido(["Las letras y los colores se cambian cuando el carrusel ya terminó y está aprobado."], 409)
    if (not isinstance(cuerpo, dict) or not cuerpo or not set(cuerpo) <= {"efecto", "variante"}
            or not all(isinstance(v, str) for v in cuerpo.values())):
        raise AjusteInvalido(["El cuerpo tiene que ser {\"efecto\": \"<id>\"} y/o {\"variante\": \"<id>\"}."])
    ficha = fichas.get(_plantilla_del_run(eventos) or "") or {}
    limpio: dict = {}
    if "efecto" in cuerpo:
        efecto = cuerpo["efecto"]
        if efecto != SIN_EFECTO and efecto not in {e.get("id") for e in ficha.get("efectos") or []}:
            raise AjusteInvalido([f"El diseño de este carrusel no tiene el efecto «{efecto}»."])
        limpio["efecto"] = efecto
    if "variante" in cuerpo:
        variante = next((v for v in ficha.get("variantes") or [] if v.get("id") == cuerpo["variante"]), None)
        if variante is None:
            raise AjusteInvalido([f"El diseño de este carrusel no tiene la paleta «{cuerpo['variante']}»."])
        limpio["variante"] = {"id": variante["id"], "reemplazos": dict(variante.get("reemplazos") or {})}
    return limpio
