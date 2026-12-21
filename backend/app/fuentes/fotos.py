"""SD1f-3 · Fotos propias de cada usuario (JPG/PNG) para sus carruseles y, después, sus pósters.

Viven en `<carpeta de fuentes del usuario>/fotos/`, fuera de Git. En esta tanda solo se suben, se listan y se
muestran; usarlas en el carrusel es SD1f-5. Reglas (las mismas ideas que la biblioteca de fuentes):
- Solo .jpg, .jpeg y .png, y el contenido tiene que serlo de verdad (firma del archivo y Pillow lo abre).
- Tope de peso (FOTO_MAX_BYTES) y de píxeles (FOTO_MAX_PIXELES): una imagen «bomba» no se descomprime.
- Se guardan ancho y alto: el póster los compara con el formato (A3 necesita mucha más resolución que Instagram).
- Nombre limpio, nunca se pisa uno existente y se escribe a un temporal antes de renombrar.
"""

from __future__ import annotations

import io
import os
import re
from pathlib import Path

from PIL import Image, ImageOps

from app import config
from app.fuentes import nube
from app.fuentes.biblioteca import NOMBRE_MAX_CHARS, _libre
from app.fuentes.cargador_fuente import FuenteError

EXTENSIONES_FOTO = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png"}
_FIRMAS = {"image/jpeg": b"\xff\xd8\xff", "image/png": b"\x89PNG\r\n\x1a\n"}
_NO_PERMITIDO = re.compile(r"[^\w .()\-]", re.UNICODE)


def carpeta_fotos(carpeta_fuentes: Path) -> Path:
    return Path(carpeta_fuentes) / "fotos"


def limpiar_nombre_foto(nombre: str) -> str:
    base = Path((nombre or "").replace("\\", "/")).name.strip()
    tallo, sufijo = os.path.splitext(base)
    sufijo = sufijo.lower()
    if sufijo not in EXTENSIONES_FOTO:
        raise FuenteError("extension_no_soportada", "Solo se aceptan fotos .jpg o .png.")
    tallo = re.sub(r"\.{2,}", ".", re.sub(r"\s+", " ", _NO_PERMITIDO.sub("_", tallo))).strip(" .")
    if not tallo:
        raise FuenteError("referencia_invalida", "El nombre de la foto está vacío.")
    return tallo[: NOMBRE_MAX_CHARS - len(sufijo)] + sufijo


def medir(datos: bytes) -> tuple[int, int]:
    """Ancho y alto leyendo solo el encabezado; FuenteError si no es una imagen válida o es demasiado grande."""
    try:
        with Image.open(io.BytesIO(datos)) as img:
            ancho, alto = img.size
            img.verify()  # detecta archivos truncados o corruptos sin decodificar todos los píxeles
    except Exception as exc:  # noqa: BLE001 - Pillow lanza varios tipos según el daño
        raise FuenteError("foto_invalida", "El archivo no es una foto válida.") from exc
    if ancho * alto > config.FOTO_MAX_PIXELES:
        raise FuenteError("foto_muy_grande", f"La foto tiene demasiados píxeles ({ancho} × {alto}).")
    return ancho, alto


def guardar_foto(nombre: str, datos: bytes, carpeta: Path) -> dict:
    """Guarda la foto en `carpeta` (ya la de fotos) y devuelve su ficha. Lanza FuenteError."""
    limpio = limpiar_nombre_foto(nombre)
    if not datos:
        raise FuenteError("fuente_vacia", "La foto está vacía.")
    if len(datos) > config.FOTO_MAX_BYTES:
        raise FuenteError(
            "foto_muy_grande", f"La foto pesa {len(datos) // 1024} KB y el máximo es {config.FOTO_MAX_BYTES // 1024} KB."
        )
    tipo = EXTENSIONES_FOTO[Path(limpio).suffix.lower()]
    if not datos.startswith(_FIRMAS[tipo]):
        raise FuenteError("foto_invalida", "El contenido no coincide con la extensión (.jpg o .png).")
    ancho, alto = medir(datos)
    carpeta.mkdir(parents=True, exist_ok=True)
    final = _libre(carpeta, limpio)
    temporal = carpeta / f".{final}.subiendo"
    temporal.write_bytes(datos)
    os.replace(temporal, carpeta / final)
    nube.publicar(carpeta / final)
    return {"nombre": final, "bytes": len(datos), "ancho": ancho, "alto": alto,
            "vence": nube.vence((carpeta / final).stat().st_mtime)}


def listar_fotos(carpeta: Path) -> list[dict]:
    """Las fotos, la más reciente primero, con su tamaño en píxeles (las ilegibles se saltan)."""
    if not carpeta.is_dir():
        return []
    fotos = []
    for r in carpeta.iterdir():
        if not r.is_file() or r.name.startswith(".") or r.suffix.lower() not in EXTENSIONES_FOTO:
            continue
        try:
            with Image.open(r) as img:
                ancho, alto = img.size
        except Exception:  # noqa: BLE001 - una foto rota no tumba la lista
            continue
        st = r.stat()
        fotos.append({"nombre": r.name, "bytes": st.st_size, "ancho": ancho, "alto": alto, "modificada": int(st.st_mtime),
                      "vence": nube.vence(st.st_mtime)})
    fotos.sort(key=lambda f: (-f["modificada"], f["nombre"]))
    return fotos


def ruta_foto(carpeta: Path, nombre: str) -> tuple[Path, str] | None:
    """La ruta y el tipo MIME de una foto existente; None si el nombre no es limpio o no existe (sin rutas raras)."""
    try:
        limpio = limpiar_nombre_foto(nombre)
    except FuenteError:
        return None
    ruta = carpeta / limpio
    if limpio != nombre or not ruta.is_file():
        return None
    return ruta, EXTENSIONES_FOTO[ruta.suffix.lower()]


# SD1f-6 · Miniaturas: la tira y el selector mostraban la foto ORIGINAL (varios MB cada una) y la pantalla se
# trababa. Se generan una vez, se guardan junto a las fotos (carpeta oculta) y se rehacen si la foto cambia.
ANCHOS_MINIATURA = (160, 320, 640)
_CARPETA_MINIATURAS = ".miniaturas"


def _ruta_miniatura(carpeta: Path, nombre: str, ancho: int) -> Path:
    return carpeta / _CARPETA_MINIATURAS / str(ancho) / f"{nombre}.jpg"


def miniatura(carpeta: Path, nombre: str, ancho: int) -> bytes | None:
    """JPEG de `ancho` px como mucho (sin agrandar), girado según EXIF. None si la foto no existe o el ancho no
    es uno de ANCHOS_MINIATURA (así nadie llena el disco pidiendo tamaños arbitrarios)."""
    hallada = ruta_foto(carpeta, nombre)
    if hallada is None or ancho not in ANCHOS_MINIATURA:
        return None
    origen = hallada[0]
    destino = _ruta_miniatura(carpeta, nombre, ancho)
    if destino.is_file() and destino.stat().st_mtime >= origen.stat().st_mtime:
        return destino.read_bytes()
    with Image.open(origen) as abierta:
        img = ImageOps.exif_transpose(abierta)
        img.thumbnail((ancho, ancho * 4), Image.Resampling.LANCZOS)
        if img.mode in ("RGBA", "LA", "P"):
            img = img.convert("RGBA")
            fondo = Image.new("RGB", img.size, "white")
            fondo.paste(img, mask=img.getchannel("A"))
            img = fondo
        salida = io.BytesIO()
        img.convert("RGB").save(salida, "JPEG", quality=82, optimize=True)
    datos = salida.getvalue()
    destino.parent.mkdir(parents=True, exist_ok=True)
    temporal = destino.with_name(f".{destino.name}.tmp")
    temporal.write_bytes(datos)
    os.replace(temporal, destino)
    return datos


def borrar_foto(carpeta: Path, nombre: str) -> bool:
    """Borra la foto y sus miniaturas; False si no existe."""
    hallada = ruta_foto(carpeta, nombre)
    if hallada is None:
        return False
    nube.quitar(hallada[0])
    hallada[0].unlink(missing_ok=True)
    for ancho in ANCHOS_MINIATURA:
        _ruta_miniatura(carpeta, nombre, ancho).unlink(missing_ok=True)
    return True
