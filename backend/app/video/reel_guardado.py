"""RV5 · El Reel que la persona armó se guarda con la pieza (pedido de Frank, 2027-01-01).

Antes vivía solo en la pestaña: al recargar había que armarlo otra vez y eso gastaba otro guion del Director. Se guarda
en `ajustes.reel_armado` (no es un evento: la pieza ya está cerrada) con lo necesario para mostrarlo y seguir eligiendo:
  {"guion": {...}, "pista": "<id>" | null, "eleccion"?: {origen, porSlide, sobrePdf, licencia}, "fotos"?: {"1": {src, alt}}}
Pasa por la misma revisión que el MP4: solo textos aprobados y fotos de este run. La letra va aparte (`ajustes.reel`).
Al corregir un texto de la pieza se olvida: diría lo de antes.
RV8: con «Reel» solo ya viene uno armado (el que la persona aprobó, `dejar_armado`) y se cambia igual que los otros.
"""
from __future__ import annotations

from typing import Any

from app.moldes import unir_textos
from app.render.exportar import motivo_no_exportable
from app.runs.ajustes import AjusteInvalido, textos_finales
from app.runs.fotos_reel_pedido import MAX_ESCENAS_CON_FOTO
from app.video.guion import pistas_de_la_biblioteca
from app.video.reel_auto import con_firma, es_reel_principal, guion_aprobado
from app.video.render import RenderError, preparar_guion, referencia_de_imagen

CLAVE = "reel_armado"
_ORIGENES = {"pieza", "pdf", "mias", "ninguna"}
_ESCENAS = {str(n) for n in range(1, MAX_ESCENAS_CON_FOTO + 1)}


def _texto(v: Any, maximo: int) -> bool:
    return isinstance(v, str) and len(v) <= maximo


def _tira(v: Any) -> bool:
    return isinstance(v, dict) and set(v) <= _ESCENAS and all(_texto(a, 200) for a in v.values())


def _eleccion(v: Any) -> bool:
    return (isinstance(v, dict) and set(v) == {"origen", "porSlide", "sobrePdf", "licencia"} and v["origen"] in _ORIGENES
            and _tira(v["porSlide"]) and _tira(v["sobrePdf"]) and _texto(v["licencia"], 120))


def validar_reel_armado(crudo: Any, ejecucion: Any) -> dict:
    """El Reel armado, limpio para guardar. 409 si la pieza no lo admite; 422 si no vale."""
    if motivo := motivo_no_exportable(ejecucion.eventos):
        raise AjusteInvalido([motivo], 409)
    if not isinstance(crudo, dict) or not {"guion"} <= set(crudo) <= {"guion", "pista", "eleccion", "fotos"}:
        raise AjusteInvalido(["«reel_armado» lleva «guion» y, si se eligieron, «pista», «eleccion» y «fotos»."])
    guion, pista, fotos = crudo["guion"], crudo.get("pista"), crudo.get("fotos")
    if not isinstance(guion, dict):
        raise AjusteInvalido(["Falta el guion."])
    if pista is not None and (not isinstance(pista, str) or pista not in pistas_de_la_biblioteca()):
        raise AjusteInvalido(["Esa pista no está en la biblioteca de sonido."])
    if "eleccion" in crudo and not _eleccion(crudo["eleccion"]):
        raise AjusteInvalido(["La elección de fotos no vale."])
    if fotos is not None and not (isinstance(fotos, dict) and set(fotos) <= _ESCENAS and all(
            isinstance(f, dict) and set(f) == {"src", "alt"} and _texto(f["alt"], 200) and isinstance(f["src"], str)
            and (ref := referencia_de_imagen(f["src"], ejecucion.run_id)) and ejecucion.obtener_imagen(ref)
            for f in fotos.values())):
        raise AjusteInvalido(["Alguna foto no es de esta pieza."])
    guion = con_firma(guion, ejecucion)
    try:
        preparar_guion(guion, ejecucion.run_id, unir_textos(textos_finales(ejecucion)), ejecucion.obtener_imagen)
    except RenderError as exc:
        raise AjusteInvalido(exc.motivos) from exc
    return {"guion": guion, "pista": pista, **{k: crudo[k] for k in ("eleccion", "fotos") if crudo.get(k) is not None}}


def dejar_armado(ejecucion: Any) -> bool:
    """RV8 · «Reel» solo recién aprobado: su Reel queda puesto como si la persona lo hubiera armado. Es el mismo guion que
    renderiza el servidor, así el MP4 ya hecho se baja al instante. False si no hay nada que poner."""
    if (not es_reel_principal(ejecucion.entrada) or CLAVE in ejecucion.ajustes or motivo_no_exportable(ejecucion.eventos)
            or (guion := guion_aprobado(ejecucion)) is None):
        return False
    ejecucion.ajustes = {**ejecucion.ajustes, CLAVE: {"guion": guion, "pista": (guion.get("musica") or {}).get("pista")}}
    return True


def fotos_en_uso(ejecucion: Any) -> set[str]:
    """Las referencias de foto del Reel guardado: no se borran al preparar otras, hasta que se arme el nuevo."""
    armado = (getattr(ejecucion, "ajustes", None) or {}).get(CLAVE) or {}
    fotos = [e["imagen"] for e in (armado.get("guion") or {}).get("escenas", []) if "imagen" in e]
    fotos += (armado.get("fotos") or {}).values()
    return {ref for f in fotos if (ref := referencia_de_imagen(f["src"], ejecucion.run_id))}
