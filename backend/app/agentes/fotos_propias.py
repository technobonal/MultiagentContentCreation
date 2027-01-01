"""SD1f-5 · Las fotos propias de la persona en los huecos de imagen de la plantilla.

Código determinista, sin LLM: cada foto va al hueco de su `rol` o, sin rol, al siguiente hueco libre en orden de
slide (la 1.ª a la portada). Se recorta al tamaño de la disposición cuya proporción más se le parece (la de la
plantilla gana si empata, por el castigo de las alternativas). Las fotos propias tienen prioridad: las del PDF
solo llenan los huecos que queden libres.
"""

from __future__ import annotations

import io
import math
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from PIL import Image, ImageOps

from app.agentes.foto_de_fuente import Disposicion, Hueco
from app.fuentes.fotos import ruta_foto

LICENCIA_PROPIA = "Fotos propias"
CENTRADO = (0.5, 0.4)  # un poco arriba del centro: en retratos y equipos las caras suelen estar en el tercio superior
CALIDAD_JPEG = 88


@dataclass(frozen=True)
class FotoPropia:
    """Misma forma que `FotoPreparada` (la colocan las mismas funciones) más su licencia."""

    datos: bytes
    mime: str
    texto_alternativo: str
    licencia: str
    disposicion: str = "base"
    pagina: int | None = None  # no sale de ninguna página del PDF
    cobertura: float = 1.0


def asignar_huecos(imagenes: list[dict], huecos: list[Hueco]) -> list[tuple[Hueco, dict]]:
    """[(hueco, imagen)]: primero las que piden `rol`, después las que piden `slide` (SD1f-6) y al final las demás,
    en el siguiente hueco libre en orden de slide. Un hueco pedido dos veces se lo queda la primera; las que no
    encuentran hueco quedan afuera (la entrada ya valida que no haya más fotos que huecos)."""
    por_campo = {h.campo: h for h in huecos}
    por_slide: dict[int, Hueco] = {}
    for h in huecos:
        por_slide.setdefault(h.slide, h)
    ocupados: dict[str, dict] = {}
    for imagen in imagenes:
        rol = imagen.get("rol")
        if rol in por_campo and rol not in ocupados:
            ocupados[rol] = imagen
    for imagen in imagenes:
        hueco = por_slide.get(imagen.get("slide")) if imagen.get("rol") is None else None
        if hueco is not None and hueco.campo not in ocupados:
            ocupados[hueco.campo] = imagen
    libres = (h for h in huecos if h.campo not in ocupados)
    for imagen in imagenes:
        if imagen.get("rol") is None and imagen.get("slide") is None:
            hueco = next(libres, None)
            if hueco is None:
                break
            ocupados[hueco.campo] = imagen
    return [(h, ocupados[h.campo]) for h in huecos if h.campo in ocupados]


def elegir_disposicion(hueco: Hueco, ancho: int, alto: int) -> Disposicion:
    """La disposición con la proporción más cercana a la de la foto (en escala logarítmica), menos su castigo."""
    proporcion = ancho / alto
    return min(hueco.disposiciones(), key=lambda d: abs(math.log(proporcion / d.proporcion)) + d.castigo)


def recortar(datos: bytes, ancho: int, alto: int) -> bytes:
    """JPEG del tamaño exacto del hueco: gira según EXIF, aplana la transparencia sobre blanco y recorta al centro."""
    return _a_jpeg(datos, lambda i: ImageOps.fit(i, (ancho, alto), Image.Resampling.LANCZOS, centering=CENTRADO))


def achicar(datos: bytes, lado: int) -> bytes:
    """JPEG de la foto ENTERA, con su lado mayor de `lado` píxeles como mucho (nunca la agranda)."""
    def entera(imagen: Image.Image) -> Image.Image:
        imagen.thumbnail((lado, lado), Image.Resampling.LANCZOS)
        return imagen
    return _a_jpeg(datos, entera)


def _a_jpeg(datos: bytes, ajustar: Callable[[Image.Image], Image.Image]) -> bytes:
    with Image.open(io.BytesIO(datos)) as original:
        imagen = ImageOps.exif_transpose(original)
        if imagen.mode in ("RGBA", "LA", "P"):
            imagen = imagen.convert("RGBA")
            fondo = Image.new("RGB", imagen.size, "white")
            fondo.paste(imagen, mask=imagen.getchannel("A"))
            imagen = fondo
        else:
            imagen = imagen.convert("RGB")
        salida = io.BytesIO()
        ajustar(imagen).save(salida, "JPEG", quality=CALIDAD_JPEG, optimize=True)
        return salida.getvalue()


def faltantes(imagenes: list[dict], carpeta: Path) -> list[str]:
    """Los archivos pedidos que no están en la carpeta de fotos de la persona (para responder 422 al crear el run)."""
    return [i["archivo"] for i in imagenes if ruta_foto(carpeta, i["archivo"]) is None]


def preparar_fotos_propias(imagenes: list[dict], huecos: list[Hueco], carpeta: Path, lado_entera: int | None = None) -> dict[str, FotoPropia]:
    """{campo: FotoPropia} listas para colocar. Una foto que ya no existe o no se puede abrir se salta. Con `lado_entera`
    no se recorta, solo se achica (el Reel la acomoda en cada diseño)."""
    salida: dict[str, FotoPropia] = {}
    for hueco, imagen in asignar_huecos(imagenes, huecos):
        encontrada = ruta_foto(carpeta, imagen["archivo"])
        if encontrada is None:
            continue
        datos = encontrada[0].read_bytes()
        with Image.open(io.BytesIO(datos)) as abierta:
            ancho, alto = ImageOps.exif_transpose(abierta).size
        disposicion = elegir_disposicion(hueco, ancho, alto)
        licencia = (imagen.get("licencia") or "").strip()
        salida[hueco.campo] = FotoPropia(
            datos=achicar(datos, lado_entera) if lado_entera else recortar(datos, disposicion.ancho, disposicion.alto),
            mime="image/jpeg",
            texto_alternativo=f"Foto propia: {Path(imagen['archivo']).stem}",
            licencia=licencia if 2 <= len(licencia) <= 120 else LICENCIA_PROPIA,
            disposicion=disposicion.id,
        )
    return salida
