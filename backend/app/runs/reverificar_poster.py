"""Corregir un póster mientras espera la decisión (UF2): la persona edita un campo y el código lo compara con la fuente.

El póster no tiene redactor ni ciclo de corrección: antes, «Arreglar» se aceptaba, gastaba un intento y no cambiaba nada.
Aquí se aplican las mismas reglas que al escribirlo (`director_poster`), sin LLM:
- un dato crítico (fecha, lugar, oferta) tiene que estar en la fuente; uno cambiado que no está sigue en rojo;
- un dato que la fuente no trae lo completa la persona: cierra el pendiente, pero no cuenta como verificado en el sello;
- en los demás campos solo se controlan las cifras.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from typing import Any

from app.agentes.director_poster import CAMPOS_CRITICOS, cifras_sueltas, respaldo_del_dato
from app.agentes.verificar_hechos import ubicar_hecho
from app.fuentes.cargador_fuente import FuenteCargada
from app.runs.aprobacion import textos_vigentes
from app.runs.reverificacion import Reverificacion, reconstruir_abiertos

SLIDE = 1
COMPLETADO = "Lo completó una persona: este dato no sale del documento."


def _de(eventos: Sequence[Mapping[str, Any]], tipo: str) -> list[Mapping[str, Any]]:
    return [e for e in eventos if e["tipo"] == tipo]


def _ultimas_por_campo(eventos: Sequence[Mapping[str, Any]]) -> dict[str, Mapping[str, Any]]:
    """La última verificación de cada campo: la afirmación es el texto que tenía el campo en ese momento."""
    textos: dict[str, str] = {}
    ultimas: dict[str, Mapping[str, Any]] = {}
    for e in eventos:
        p = e["payload"]
        if e["tipo"] == "escribir_texto":
            textos[p["campo"]] = p["texto"]
        elif e["tipo"] == "editada":
            textos[p["campo"]] = p["texto_despues"]
        elif e["tipo"] == "verificacion_fidelidad":
            ultimas |= {campo: p for campo, texto in textos.items() if texto == p["afirmacion"]}
    return ultimas


def _juzgar(
    campo: str, texto: str, previa: Mapping[str, Any] | None, escrito: bool, fuente: FuenteCargada,
) -> tuple[str | None, dict | None, str]:
    """(veredicto, cita, motivo) del texto actual. Veredicto None = no hay nada que afirmar contra la fuente."""
    if campo not in CAMPOS_CRITICOS:
        faltan = cifras_sueltas(texto, fuente.texto)
        if faltan:
            return "no_respaldada", None, f"la cifra {', '.join(faltan)} no está en la fuente"
        return ("no_aplica", None, "No tiene cifras que comparar con la fuente.") if previa else (None, None, "")
    cita = previa["cita"] if previa else None
    motivos = respaldo_del_dato(campo, texto, cita["fragmento"]) if cita else []
    if cita is None or motivos:  # con su cita no alcanza: quizá escribió otro dato que la fuente sí dice
        # En el póster el dato empieza con mayúscula; dentro de una oración del documento, no.
        hallada = ubicar_hecho(texto, fuente.fragmentos) or ubicar_hecho(texto[:1].lower() + texto[1:], fuente.fragmentos)
        if hallada is not None:
            cita, motivos = {"fragmento": hallada.texto, "inicio": hallada.inicio, "fin": hallada.fin}, []
    if cita is None:
        return (None, None, "") if not escrito else ("no_verificada", None, "El dato no aparece en la fuente.")
    if motivos:
        return "no_respaldada", cita, "; ".join(motivos)
    return "respaldada", cita, "El dato coincide con la cita de la fuente."


def revision_tras_editar(eventos: Sequence[Mapping[str, Any]], fuente: FuenteCargada) -> list[tuple[str, dict, int | None]]:
    """Los eventos del revisor (tipo, payload, causa) para los textos vigentes. Se revisan todos los campos: una edición
    deja sin efecto los veredictos anteriores del slide, también los de los campos que no cambiaron."""
    escritos = {e["payload"]["campo"] for e in _de(eventos, "escribir_texto")}
    ultimas = _ultimas_por_campo(eventos)
    abiertos = reconstruir_abiertos(eventos)
    n_afirmacion = max((int(e["payload"]["afirmacion_id"][1:]) for e in _de(eventos, "verificacion_fidelidad")), default=0)
    n_hallazgo = max((int(e["payload"]["hallazgo_id"][1:]) for e in _de(eventos, "hallazgo_abierto")), default=0)
    salida: list[tuple[str, dict, int | None]] = []
    for (_, campo), texto in textos_vigentes(eventos).items():
        previa = ultimas.get(campo)
        veredicto, cita, motivo = _juzgar(campo, texto, previa, campo in escritos, fuente)
        if veredicto is not None:
            if previa is None:
                n_afirmacion += 1
            salida.append(("verificacion_fidelidad", {
                "afirmacion_id": previa["afirmacion_id"] if previa else f"a{n_afirmacion}", "afirmacion": texto,
                "clasificacion": "opinion_cta" if veredicto == "no_aplica" else "factual",
                "veredicto": veredicto, "cita": cita, "motivo": motivo,
            }, None))
        mal = veredicto == "no_respaldada"
        propios = [h for h in abiertos if h.payload["explicacion"].startswith(f"{campo}: ")]
        for h in propios:
            salida.append(("hallazgo_corregido", {
                "hallazgo_id": h.hallazgo_id, "resultado": "persiste" if mal else "corregido",
                "reevaluacion": motivo or COMPLETADO,
            }, h.seq_abierto))
        if mal and not propios:
            n_hallazgo += 1
            critico = campo in CAMPOS_CRITICOS
            salida.append(("hallazgo_abierto", {
                "hallazgo_id": f"h{n_hallazgo}", "dimension": "fidelidad", "gravedad": "bloqueante" if critico else "mayor",
                "evidencia": cita["fragmento"] if cita else texto, "explicacion": f"{campo}: {motivo}",
                "accion": "Copiar el dato tal como lo dice la fuente." if critico else "Quitar la cifra o usar la que dice la fuente.",
                "responsable": "director_creativo",
            }, None))
    return salida


def reverificador_poster(ejecucion: Any, fuente: FuenteCargada) -> Callable[[Reverificacion], Any]:
    """Aplica las ediciones de la persona y vuelve a revisar el póster, sin cerrar el run."""

    async def reverificar(pedido: Reverificacion) -> None:
        for ed in pedido.ediciones:
            await ejecucion.emitir(
                agente="humano", tipo="editada", slide=ed.slide,
                payload={"campo": ed.campo, "texto_antes": ed.texto_antes, "texto_despues": ed.texto_despues},
            )
        for tipo, payload, causa in revision_tras_editar(ejecucion.eventos, fuente):
            await ejecucion.emitir(agente="revisor", tipo=tipo, slide=SLIDE, payload=payload,
                                   **({} if causa is None else {"causa": causa}))

    return reverificar
