"""Resolución de la entrada: reglas que cruzan archivos (regla 3 del SPEC).

El esquema de entrada solo cubre la forma. Aquí se carga el catálogo de plantillas y se
comprueba que la entrada encaje con una plantilla concreta. Las reglas son las mismas que
aplica contracts/validate.py (`reglas_cruzadas`); una prueba corre todos los ejemplos de
contracts/input/examples para que las dos implementaciones no se separen.
"""

import json
from dataclasses import dataclass
from pathlib import Path

from app import config


@dataclass(frozen=True)
class Resolucion:
    """Lo que se decidió a partir de la entrada: plantilla, cómo se eligió y número de slides."""

    ficha: dict  # ficha completa de la plantilla (card.json sin su $comment raíz)
    plantilla_id: str  # identificador de la plantilla
    modo_plantilla: str  # "fijo" si la eligió el usuario, "auto" si la eligió el sistema
    num_slides: int  # número de slides resuelto (incluye el de fuentes)


# PO1-c5 (c5-8f): fotos propias del Reel solo, una por escena (portada, 2 y 3: nunca el cierre, porque un Reel tiene al menos 4 escenas).
MAX_FOTOS_REEL = 3


def errores_fotos_reel(entrada: dict) -> list[str]:
    """PO1-c5 (c5-8f) · «Reel» solo: hasta MAX_FOTOS_REEL fotos, cada una en su escena (1 = portada; el cierre no
    lleva foto). Misma regla en contracts/validate.py y backend/app/resolution.py."""
    if not (entrada.get("video") or {}).get("principal"):
        return []
    imagenes = entrada.get("recursos", {}).get("imagenes", [])
    errores = []
    if len(imagenes) > MAX_FOTOS_REEL:
        errores.append(f"el Reel lleva hasta {MAX_FOTOS_REEL} fotos y llegaron {len(imagenes)}")
    for imagen in imagenes:
        if imagen.get("rol") is not None or imagen.get("slide") not in range(1, MAX_FOTOS_REEL + 1):
            errores.append(f"la imagen {imagen['archivo']} del Reel tiene que ir en una escena de 1 a {MAX_FOTOS_REEL}")
    slides = [imagen.get("slide") for imagen in imagenes]
    if len(set(slides)) != len(slides):
        errores.append("dos fotos del Reel van en la misma escena")
    return errores


def cargar_fichas(carpeta: Path | None = None) -> dict[str, dict]:
    """Carga las fichas card.json del catálogo, indexadas por su id.

    Un JSON roto sube como error (500 visible); no se ignora.
    """
    carpeta = carpeta or config.CATALOGO_DIR
    fichas = {}
    # Una carpeta por plantilla; el orden estable hace repetible la elección en modo auto.
    for ruta in sorted(carpeta.glob("*/card.json")):
        with open(ruta, encoding="utf-8") as f:
            ficha = json.load(f)
        ficha.pop("$comment", None)  # el comentario raíz es documentación, no parte de la ficha
        fichas[ficha.get("id", ruta.parent.name)] = ficha
    return fichas


def errores_de_plantilla(entrada: dict, ficha: dict) -> list[str]:
    """Reglas de la entrada contra UNA plantilla ya elegida (mismos mensajes que validate.py)."""
    errores = []
    # PO1: la plantilla tiene que ser del formato pedido (un póster no sale de una plantilla de carrusel).
    formato = entrada.get("destino", {}).get("formato")
    if ficha.get("formato") != formato:
        errores.append(f"la plantilla {ficha['id']} es de formato {ficha.get('formato')} y el destino pide {formato}")
    # PO1: el objetivo del póster (evento, mensaje central, promoción) lo elige el cliente; la plantilla debe ser de ese.
    objetivo = entrada.get("destino", {}).get("objetivo")
    if objetivo is not None and ficha.get("tipo_mensaje") != objetivo:
        errores.append(f"la plantilla {ficha['id']} es para {ficha.get('tipo_mensaje')} y el póster pide {objetivo}")
    n = entrada.get("destino", {}).get("num_slides", {})
    # Número de slides fijo y plantilla deben coincidir.
    if n.get("modo") == "fijo" and n.get("valor") != len(ficha["slides"]):
        errores.append(
            f"plantilla fija de {len(ficha['slides'])} slides contra num_slides fijo en {n.get('valor')}"
        )
    # El idioma de salida debe estar entre los idiomas probados de la plantilla.
    idioma = entrada.get("fuente", {}).get("idioma_salida")
    if idioma not in ficha["idiomas"]:
        errores.append(f"la plantilla {ficha['id']} no fue probada en el idioma {idioma}")
    # PO1-c5 (c5-8f): el Reel solo no usa plantilla: sus fotos van una por escena (portada a escena 4; el cierre no
    # lleva foto) y no se miden contra los huecos del carrusel.
    if (entrada.get("video") or {}).get("principal"):
        return errores  # sus fotos las revisa `errores_fotos_reel`
    # Cada imagen del usuario debe apuntar a un campo de imagen declarado en la ficha.
    campos_imagen = {
        c["nombre"].strip("{}") for s in ficha["slides"] for c in s["campos"] if c["tipo"] == "imagen"
    }
    for imagen in entrada.get("recursos", {}).get("imagenes", []):
        if imagen.get("rol") is not None and imagen["rol"] not in campos_imagen:  # regla 7: la foto entra solo por un campo declarado
            errores.append(f"la imagen {imagen['archivo']} apunta al rol '{imagen['rol']}', que la plantilla no declara")
    imagenes = entrada.get("recursos", {}).get("imagenes", [])
    slides_con_imagen = {s["numero"] for s in ficha["slides"] for c in s["campos"] if c["tipo"] == "imagen"}
    for imagen in imagenes:  # SD1f-6: el slide pedido tiene que tener un hueco de imagen
        if imagen.get("rol") is None and imagen.get("slide") is not None and imagen["slide"] not in slides_con_imagen:
            errores.append(f"la imagen {imagen['archivo']} apunta al slide {imagen['slide']}, que no tiene hueco de imagen")
    if len(imagenes) > len(campos_imagen):  # SD1f-5: cada foto necesita su hueco
        errores.append(f"hay {len(imagenes)} imágenes y la plantilla {ficha['id']} tiene {len(campos_imagen)} huecos de imagen")
    return errores


def _es_compatible(entrada: dict, ficha: dict) -> bool:
    """¿Sirve esta plantilla para una entrada con plantilla en modo auto?"""
    destino = entrada.get("destino", {})
    # La red y el formato de la ficha deben ser los del destino pedido. PO1: una ficha «multiplataforma» (el
    # póster) sirve sin importar la red; el formato se compara en `errores_de_plantilla`.
    if ficha.get("plataforma") not in ("multiplataforma", destino.get("red")):
        return False
    return not errores_de_plantilla(entrada, ficha)


def resolver(entrada: dict, fichas: dict[str, dict]) -> tuple[Resolucion | None, list[str]]:
    """Decide la plantilla y el número de slides. Devuelve (resolución, errores).

    Con errores la resolución es None. La entrada ya debe haber pasado el esquema.
    """
    errores_reel = errores_fotos_reel(entrada)  # c5-8f: las fotos del Reel solo, una por escena
    if errores_reel:
        return None, errores_reel
    # PO1-c5: la música pedida para el Reel tiene que existir en la biblioteca (misma regla que validate.py).
    pista = ((entrada.get("video") or {}).get("musica") or {}).get("pista")
    if pista is not None:
        from app.video.guion import pistas_de_la_biblioteca  # diferido: solo cuando se pide un Reel con música
        if pista not in pistas_de_la_biblioteca():
            return None, [f"la pista «{pista}» del Reel no está en la biblioteca de sonido"]
    plantilla = entrada.get("diseno", {}).get("plantilla", {})
    if plantilla.get("modo") == "fijo":
        pid = plantilla.get("valor")
        if pid not in fichas:  # la plantilla fija debe existir en el catálogo
            return None, [f"plantilla fija inexistente en templates/catalog: {pid}"]
        ficha, modo = fichas[pid], "fijo"
        errores = errores_de_plantilla(entrada, ficha)
        if errores:  # la plantilla fija contradice otro dato de la entrada
            return None, errores
    else:
        # Con plantilla en auto gana una recomendada para el tipo de publicación pedido (`ideal_para`); entre ellas,
        # la principal de ese tipo (si tiene una), después la de por defecto; si no, la primera compatible (orden
        # estable por id).
        publicacion = entrada.get("destino", {}).get("publicacion")
        principal = config.PLANTILLA_PRINCIPAL_POR_PUBLICACION.get(publicacion or "")
        orden = sorted(fichas.items(), key=lambda par: (
            publicacion is not None and publicacion not in (par[1].get("ideal_para") or []),
            par[0] != principal, par[0] != config.PLANTILLA_POR_DEFECTO, par[0]))
        candidatas = [f for _, f in orden if _es_compatible(entrada, f)]
        if not candidatas:  # ninguna encaja: error visible, no se elige "la más parecida"
            return None, ["ninguna plantilla del catálogo cumple la entrada (red, idioma, número de slides o imágenes)"]
        ficha, modo = candidatas[0], "auto"
    return Resolucion(ficha=ficha, plantilla_id=ficha["id"], modo_plantilla=modo, num_slides=len(ficha["slides"])), []
