"""E4 · La marca de una persona: cómo firma y el estilo con el que arranca cada pieza nueva.

Se guarda una sola vez, dentro de su `Usuario` (se exporta y se borra con la cuenta). Es un punto de partida: el
formulario llega listo y cada pieza puede cambiar lo que quiera. Nunca reemplaza al autor del documento: quién escribió
la fuente lo dice siempre la persona. Todo se valida contra el catálogo, sin LLM.
"""
from __future__ import annotations

import re

from app.cuentas import IDIOMAS, CuentaError

NOMBRE_MARCA_MAX = 60
TAMANOS_LETRA = ("pequena", "mediana", "grande")
AUTO, SIN_EFECTO = "auto", "ninguno"
CAMPOS = ("nombre", "usuario", "plantilla", "variante", "tamano_letra", "efecto", "idioma", "en_imagen")
_USUARIO = re.compile(r"[a-z0-9_](?:[a-z0-9_.]{0,28}[a-z0-9_])?")  # las reglas de Instagram: hasta 30, sin punto en la punta
_ENLACE = re.compile(r"^(?:https?://)?(?:www\.)?instagram\.com/([^/?#]+).*$", re.IGNORECASE)


def _usuario(valor: str) -> str:
    """`@Mi.Cuenta`, `mi.cuenta` o el enlace del perfil → `mi.cuenta` (se guarda sin arroba)."""
    limpio = _ENLACE.sub(r"\1", valor.strip()).lstrip("@").casefold()
    if limpio and (not _USUARIO.fullmatch(limpio) or ".." in limpio):
        raise CuentaError("El usuario de Instagram lleva solo letras sin tilde, números, puntos y guiones bajos (hasta 30).")
    return limpio


def validar_marca(datos: dict, fichas: dict[str, dict]) -> dict:
    """La marca completa y limpia, o `CuentaError` con el motivo. `fichas`: el catálogo de plantillas."""
    datos = {c: v for c, v in datos.items() if c != "logo"}  # el logo se sube aparte: su huella la pone el servidor
    sobran = set(datos) - set(CAMPOS)
    if sobran:
        raise CuentaError(f"Tu marca no tiene estos campos: {', '.join(sorted(sobran))}.")
    if any(not isinstance(v, str) for v in datos.values()):
        raise CuentaError("Cada dato de tu marca debe ser texto.")
    nombre = " ".join(datos.get("nombre", "").split())
    if len(nombre) > NOMBRE_MARCA_MAX:
        raise CuentaError(f"El nombre de tu marca puede tener hasta {NOMBRE_MARCA_MAX} caracteres.")

    carruseles = {i: f for i, f in fichas.items() if (f.get("formato") or "").startswith("carrusel") or not f.get("formato")}
    plantilla = datos.get("plantilla") or AUTO
    if plantilla != AUTO and plantilla not in carruseles:
        raise CuentaError("Ese diseño no está en el catálogo.")
    variante = datos.get("variante") or AUTO
    if variante != AUTO and variante not in {v["id"] for v in carruseles.get(plantilla, {}).get("variantes") or []}:
        raise CuentaError("Ese diseño no tiene esos colores.")
    efecto = datos.get("efecto") or AUTO
    de = [carruseles[plantilla]] if plantilla != AUTO else carruseles.values()
    if efecto not in (AUTO, SIN_EFECTO) and efecto not in {e["id"] for f in de for e in f.get("efectos") or []}:
        raise CuentaError("Ese diseño no tiene ese efecto de letras.")
    tamano = datos.get("tamano_letra") or "mediana"
    if tamano not in TAMANOS_LETRA:
        raise CuentaError(f"Tamaño de letra no disponible (opciones: {', '.join(TAMANOS_LETRA)}).")
    idioma = datos.get("idioma") or "es"
    if idioma not in IDIOMAS:
        raise CuentaError(f"Idioma no disponible (opciones: {', '.join(IDIOMAS)}).")
    en_imagen = datos.get("en_imagen") or "si"
    if en_imagen not in ("si", "no"):
        raise CuentaError("Firmar la imagen es «si» o «no».")
    return {"nombre": nombre, "usuario": _usuario(datos.get("usuario", "")), "plantilla": plantilla,
            "variante": variante, "tamano_letra": tamano, "efecto": efecto, "idioma": idioma, "en_imagen": en_imagen}
