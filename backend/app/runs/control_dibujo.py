"""Control del slide terminado (2026-12-22, pedido de Frank tras run_55b92078: «todo apareció en verde»).

El lienzo de la persona mide por código el dibujo REAL de cada slide (letras sobre una foto, texto cortado, letras
fuera del slide) mientras el run espera la decisión, y lo manda con `POST /api/runs/{id}/control_dibujo`. Aquí se
valida ANTES de emitir (un evento inválido haría fallar el run) y se evita repetir el mismo control en cada repintado.
El semáforo (`semaforo.py`) toma el último control de cada slide: un slide arreglado vuelve a verde.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from app.events.validador import comprobar_evento

TIPO = "control_dibujo"


class ControlInvalido(Exception):
    """El cuerpo no cumple el contrato o nombra slides que el run no tiene."""

    def __init__(self, motivos: list[str]):
        super().__init__("; ".join(motivos))
        self.motivos = motivos


def validar_control(cuerpo: Any, eventos: Sequence[Mapping[str, Any]], run_id: str) -> dict:
    """Payload listo para emitir. Lanza ControlInvalido con los motivos si no sirve."""
    if not isinstance(cuerpo, dict):
        raise ControlInvalido(["el cuerpo debe ser un objeto con «slides» y «problemas»"])
    payload = {"slides": cuerpo.get("slides"), "problemas": cuerpo.get("problemas")}
    prueba = {"version": "0.1", "run_id": run_id, "seq": len(eventos) + 1, "timestamp": "2026-01-01T00:00:00.000+00:00",
              "origen": "real", "agente": "sistema", "tipo": TIPO, "payload": payload}
    motivos = comprobar_evento(prueba)
    if motivos:
        raise ControlInvalido(list(motivos))
    del_run = {e.get("slide") for e in eventos if isinstance(e.get("slide"), int)}
    ajenos = sorted({*payload["slides"], *(p["slide"] for p in payload["problemas"])} - del_run)
    if ajenos:
        raise ControlInvalido([f"el run no tiene los slides {ajenos}"])
    fuera = sorted({p["slide"] for p in payload["problemas"]} - set(payload["slides"]))
    if fuera:
        raise ControlInvalido([f"hay problemas de slides que no se midieron: {fuera}"])
    return payload


def _clave(problemas: Sequence[Mapping[str, Any]], slide: int) -> list[tuple]:
    return sorted((p["campo"], p["tipo"]) for p in problemas if p["slide"] == slide)


def es_repetido(payload: Mapping[str, Any], eventos: Sequence[Mapping[str, Any]]) -> bool:
    """True si cada slide medido ya tiene, en su último control, los mismos problemas y nada cambió en él después
    (los repintados del lienzo mandan el mismo control muchas veces: no se llena el run de eventos iguales)."""
    ultimo: dict[int, Mapping[str, Any]] = {}
    cambio: dict[int, int] = {}
    for e in eventos:
        if e.get("tipo") == TIPO:
            for n in e["payload"]["slides"]:
                ultimo[n] = e
        elif e.get("tipo") in ("escribir_texto", "editada", "colocar_imagen") and isinstance(e.get("slide"), int):
            cambio[e["slide"]] = e["seq"]
    for n in payload["slides"]:
        previo = ultimo.get(n)
        if previo is None or previo["seq"] < cambio.get(n, 0):
            return False
        if _clave(previo["payload"]["problemas"], n) != _clave(payload["problemas"], n):
            return False
    return True
