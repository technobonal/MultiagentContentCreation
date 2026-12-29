"""E4-2 · El logo de una marca: se sube una vez y queda listo para cualquier diseño, claro u oscuro.

Un logo transparente se pierde sobre un fondo de su mismo tono, y uno con fondo propio se ve como un recuadro pegado.
Por eso se guarda como una foto de perfil: un círculo con el fondo que más lo destaca, elegido por código (contraste).
Vive en el almacén (`cuentas/logos/<id>.png`); la marca solo guarda su huella. Cada run se lleva su copia: cambiar el
logo después no cambia las piezas ya hechas.
"""
from __future__ import annotations

import hashlib
import io

from PIL import Image, ImageChops, ImageDraw, ImageOps, ImageStat

from app.almacen import Almacen
from app.cuentas import CuentaError, Usuario
from app.fuentes.cargador_fuente import FuenteError
from app.fuentes.fotos import medir

PREFIJO_LOGOS = "cuentas/logos/"
LOGO_MAX_BYTES = 2 * 1024 * 1024
LADO = 320  # se dibuja a 130 px como mucho: nítido también al imprimir el póster
REFERENCIA_LOGO = "logo-marca"
_FIRMAS = (b"\xff\xd8\xff", b"\x89PNG\r\n\x1a\n")
_DENTRO = 0.68  # un cuadrado de este lado entra entero en el círculo
_TINTA, _BLANCO = (10, 13, 24), (255, 255, 255)
_PAREJO = 18  # cuánto pueden variar las esquinas para llamarlo «fondo liso»


def clave_logo(usuario_id: str) -> str:
    return f"{PREFIJO_LOGOS}{usuario_id}.png"


def _luminancia(rgb: tuple[float, ...]) -> float:
    canales = [c / 255 / 12.92 if c / 255 <= 0.03928 else ((c / 255 + 0.055) / 1.055) ** 2.4 for c in rgb[:3]]
    return 0.2126 * canales[0] + 0.7152 * canales[1] + 0.0722 * canales[2]


def _fondo_que_destaca(img: Image.Image) -> tuple[int, int, int]:
    """Tinta o blanco: el que más contrasta con el color medio de lo que sí está dibujado."""
    media = _luminancia(tuple(ImageStat.Stat(img.convert("RGB"), mask=img.getchannel("A")).mean))
    con_tinta = (max(media, _luminancia(_TINTA)) + 0.05) / (min(media, _luminancia(_TINTA)) + 0.05)
    return _TINTA if con_tinta >= 1.05 / (media + 0.05) else _BLANCO


def _fondo_liso(img: Image.Image) -> tuple[int, int, int] | None:
    """El color del fondo si las cuatro esquinas son (casi) del mismo; None en una foto."""
    w, h = img.size
    esquinas = [img.getpixel(p)[:3] for p in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1))]
    parejas = all(max(c) - min(c) <= _PAREJO for c in zip(*esquinas))
    return esquinas[0] if parejas else None


def procesar_logo(datos: bytes) -> bytes:
    """PNG de LADO × LADO, circular y transparente por fuera. `CuentaError` si no es un JPG o PNG válido."""
    if not datos or len(datos) > LOGO_MAX_BYTES:
        raise CuentaError(f"El logo puede pesar hasta {LOGO_MAX_BYTES // (1024 * 1024)} MB.")
    if not datos.startswith(_FIRMAS):
        raise CuentaError("El logo tiene que ser una imagen JPG o PNG.")
    try:
        medir(datos)
        with Image.open(io.BytesIO(datos)) as abierta:
            img = ImageOps.exif_transpose(abierta).convert("RGBA")
    except FuenteError as exc:
        raise CuentaError("Esa imagen no se puede leer o es demasiado grande. Prueba con otra.") from exc
    except Exception as exc:  # noqa: BLE001 - Pillow lanza varios tipos según el daño
        raise CuentaError("Esa imagen está dañada. Prueba con otra.") from exc

    # Lo casi invisible (halos de 1 o 2 %) no cuenta para recortar.
    dibujado = img.getchannel("A").point(lambda a: 255 if a > 16 else 0).getbbox()
    if dibujado is None:
        raise CuentaError("Ese logo está vacío: la imagen es toda transparente.")
    transparente = img.getchannel("A").getextrema()[0] < 250
    if transparente:
        img = img.crop(dibujado)
        fondo = _fondo_que_destaca(img)
    else:
        fondo = _fondo_liso(img)
        if fondo is not None:  # sin el margen que trae el archivo: el logo se ve más grande
            resta = ImageChops.difference(img.convert("RGB"), Image.new("RGB", img.size, fondo)).convert("L")
            img = img.crop(resta.point(lambda v: 255 if v > _PAREJO else 0).getbbox() or (0, 0, *img.size))

    if fondo is None:  # una foto: llena el círculo
        lienzo = ImageOps.fit(img, (LADO, LADO), Image.Resampling.LANCZOS)
    else:
        lienzo = Image.new("RGBA", (LADO, LADO), (*fondo, 255))
        chico = ImageOps.contain(img, (int(LADO * _DENTRO), int(LADO * _DENTRO)), Image.Resampling.LANCZOS)
        lienzo.alpha_composite(chico, ((LADO - chico.width) // 2, (LADO - chico.height) // 2))
    mascara = Image.new("L", (LADO * 4, LADO * 4), 0)
    ImageDraw.Draw(mascara).ellipse((0, 0, LADO * 4 - 1, LADO * 4 - 1), fill=255)
    lienzo.putalpha(mascara.resize((LADO, LADO), Image.Resampling.LANCZOS))
    salida = io.BytesIO()
    lienzo.save(salida, "PNG", optimize=True)
    return salida.getvalue()


def huella(png: bytes) -> str:
    return hashlib.sha256(png).hexdigest()[:12]


def marca_del_run(usuario: Usuario, almacen: Almacen) -> tuple[dict, bytes | None]:
    """Lo que firma la imagen de un run nuevo (payload `marca` de run_iniciada) y los bytes del logo. ({}, None) si no
    guardó su marca o pidió no firmar. Lee del almacén: desde la API, en un hilo."""
    marca = usuario.marca
    if not marca or marca.get("en_imagen") == "no":
        return {}, None
    logo = almacen.leer(clave_logo(usuario.id)) if marca.get("logo") else None
    firma = {c: marca[c] for c in ("nombre", "usuario") if marca.get(c)}
    return ({**firma, "logo": REFERENCIA_LOGO} if logo else firma), logo
