"""ajustes.py — Retoques de una pieza ya terminada: el efecto de las letras grandes, la paleta y los textos.

Un carrusel aprobado se puede retocar sin volver a generarlo: cambiar el efecto o la paleta (una de las que el diseño ya
trae, pensadas para que se lean bien) no toca ningún texto ni cita, así que el semáforo y el sello siguen valiendo.
El ajuste NO es un evento (los eventos de un run cerrado no se tocan): se guarda aparte, junto al run (`run.json` →
`ajustes`), y el lienzo y la exportación lo aplican sobre lo que eligió el run.

Corregir un texto (`textos`) tampoco es un evento ni pasa por el revisor (pedido de Frank: el cliente no espera). Para
que el sello no diga «respaldada» de una frase que nadie comprobó, el lienzo deja de contar como respaldadas las
afirmaciones que ya no están en el texto corregido (`ajustesRun.ts`).
"""
from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any

from app.render.exportar import ESTADOS_EXPORTABLES, estado_final
from app.runs.aprobacion import textos_vigentes, validar_ediciones
from app.video.guion import errores_de_letra

SIN_EFECTO = "ninguno"


class AjusteInvalido(ValueError):
    """El pedido de ajuste no vale; `motivos` explica por qué (para la respuesta 409/422)."""

    def __init__(self, motivos: list[str], codigo: int = 422):
        super().__init__("; ".join(motivos))
        self.motivos = motivos
        self.codigo = codigo


def plantilla_del_run(eventos: Sequence[Mapping[str, Any]]) -> str | None:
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
    ficha = fichas.get(plantilla_del_run(eventos) or "") or {}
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


def validar_letra_reel(letra: Any, eventos: Sequence[Mapping[str, Any]]) -> dict:
    """La letra del Reel elegida mirándolo, `{"efecto"?, "efecto_en"?}`, tal como queda entera: sin `efecto` es la de la
    pieza y sin `efecto_en` va en todos lados. Los valores son los del contrato del guion, iguales en todos los estilos."""
    if estado_final(eventos) not in ESTADOS_EXPORTABLES:
        raise AjusteInvalido(["Las letras del Reel se cambian cuando la pieza ya está aprobada."], 409)
    if not isinstance(letra, dict) or not set(letra) <= {"efecto", "efecto_en"}:
        raise AjusteInvalido(["«reel» solo lleva «efecto» y «efecto_en»."])
    motivos = errores_de_letra({k: v for k, v in letra.items() if (k, v) != ("efecto", SIN_EFECTO)})
    if motivos:
        raise AjusteInvalido(motivos)
    return dict(letra)


# RV8 · Una escena del Reel se lee de un vistazo; el cierre, con el margen de `largo_permitido`, da los 80 del contrato del guion.
LARGO_ESCENA = {"titulo": 90, "cuerpo": 140, "cta": 77}


def ficha_de_reel(eventos: Sequence[Mapping[str, Any]]) -> dict:
    """Los campos que se corrigen en un «Reel» solo: uno por escena (no tiene plantilla de la cual sacar los límites)."""
    return {"slides": [
        {"numero": slide, "campos": [{"nombre": campo, "tipo": "texto", "origen_valor": "llm", "longitud_max": LARGO_ESCENA[campo]}]}
        for slide, campo in textos_vigentes(eventos) if campo in LARGO_ESCENA
    ]}


def validar_textos(
    crudos: Any, eventos: Sequence[Mapping[str, Any]], ficha: Mapping[str, Any], previos: Sequence[Mapping[str, Any]] = (),
) -> list[dict]:
    """Las correcciones de texto a guardar: las `previos` con las nuevas encima, ordenadas. Solo los campos que escribió
    el redactor y con su límite, igual que al aprobar. Volver a escribir el texto original quita la corrección."""
    if estado_final(eventos) not in ESTADOS_EXPORTABLES:
        raise AjusteInvalido(["El texto se corrige aquí cuando la pieza ya está aprobada."], 409)
    if not isinstance(crudos, list) or not crudos:
        raise AjusteInvalido(["«textos» tiene que ser una lista con al menos una corrección."])
    motivos: list[str] = []
    nuevas = validar_ediciones(crudos, eventos, ficha, motivos)
    if motivos:
        raise AjusteInvalido(motivos)
    vigentes = {(t["slide"], t["campo"]): t["texto"] for t in previos}
    for crudo in crudos:
        vigentes.pop((crudo["slide"], crudo["campo"]), None)
    vigentes.update({(e.slide, e.campo): e.texto_despues for e in nuevas})
    return [{"slide": s, "campo": c, "texto": t} for (s, c), t in sorted(vigentes.items())]


def textos_finales(ejecucion: Any) -> dict[tuple[int, str], str]:
    """Los textos que se publican: los aprobados con las correcciones hechas después encima."""
    textos = textos_vigentes(ejecucion.eventos)
    corregidos = (getattr(ejecucion, "ajustes", None) or {}).get("textos") or []
    return {**textos, **{(t["slide"], t["campo"]): t["texto"] for t in corregidos}}
