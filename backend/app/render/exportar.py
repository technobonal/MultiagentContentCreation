"""exportar.py — P1 · El carrusel aprobado como archivos: un PNG de 1080×1350 por slide, en un ZIP o en un PDF.

No redibuja nada: abre la propia página en un Chromium sin ventana (Playwright), en la vista `#/exportar/<run_id>`, y
fotografía cada slide. Así el archivo es idéntico al lienzo (mismo pintado, tipografías y fotos). La página marca
`<html data-export="listo">` cuando todo cargó, o `"error"` con el motivo.

Solo se exporta un carrusel que una persona aprobó (o que el revisor aprobó sin pedir una): nunca uno rechazado ni uno
que todavía espera decisión. La captura es síncrona (Playwright sync): la ruta la corre en un hilo aparte, así el
servidor sigue atendiendo a la página que se está fotografiando.
"""
from __future__ import annotations

import io
import zipfile
from collections.abc import Mapping, Sequence
from typing import Any

ESTADOS_EXPORTABLES = frozenset({"aprobada", "aprobada_con_advertencias", "aprobada_sin_visto_bueno"})
ANCHO, ALTO = 1080, 1350
ESPERA_MS = 60_000


class ExportarError(Exception):
    """El carrusel no se pudo exportar (no está aprobado o la página no pudo dibujarlo)."""


def estado_final(eventos: Sequence[Mapping[str, Any]]) -> str | None:
    """El estado final del run, o None si todavía no terminó."""
    for evento in reversed(eventos):
        if evento.get("tipo") == "run_finalizada":
            return evento["payload"]["estado_final"]
    return None


def es_poster(eventos: Sequence[Mapping[str, Any]]) -> bool:
    """PO1-c4: el run es un póster (run_iniciada con `pieza: poster`); sin `pieza` es un carrusel."""
    for evento in eventos:
        if evento.get("tipo") == "run_iniciada":
            return (evento.get("payload") or {}).get("pieza") == "poster"
    return False


def motivo_no_exportable(eventos: Sequence[Mapping[str, Any]]) -> str | None:
    """Por qué este run no se puede exportar todavía, o None si se puede."""
    pieza = "El póster" if es_poster(eventos) else "El carrusel"
    final = estado_final(eventos)
    if final is None:
        return f"{pieza} todavía no terminó: apruébalo primero."
    if final not in ESTADOS_EXPORTABLES:
        return f"{pieza} terminó como «{final}»: solo se exporta uno aprobado."
    return None


def capturar_slides(url_base: str, run_id: str, espera_ms: int = ESPERA_MS, revision: bool = False,
                    cookies: dict[str, str] | None = None, escala: int = 1) -> list[bytes]:
    """Un PNG por slide, en orden, fotografiando la vista de exportación de la página.

    `revision` (F4 tanda 3): fotografía el carrusel mientras espera la decisión (para el crítico visual), no solo uno
    terminado. La ruta de exportar nunca lo usa: solo se descarga un carrusel aprobado.
    `cookies` (SD1c): la sesión de quien pide. El navegador sin ventana entra como esa persona y ve solo lo suyo.
    `escala` (PO1-c4): 2 fotografía al doble (2160×2700) para imprimir en A4 a unos 290 ppp."""
    from playwright.sync_api import Error as ErrorPlaywright, sync_playwright

    try:
        with sync_playwright() as p:
            navegador = p.chromium.launch()
            try:
                contexto = navegador.new_context(viewport={"width": ANCHO, "height": ALTO}, device_scale_factor=escala)
                if cookies:
                    contexto.add_cookies([{"name": k, "value": v, "url": url_base} for k, v in cookies.items()])
                pagina = contexto.new_page()
                consulta = "?revision=1" if revision else ""
                pagina.goto(f"{url_base.rstrip('/')}/{consulta}#/exportar/{run_id}")
                pagina.wait_for_function("document.documentElement.dataset.export !== undefined", timeout=espera_ms)
                marca = pagina.evaluate("[document.documentElement.dataset.export, document.documentElement.dataset.exportError]")
                if marca[0] != "listo":
                    raise ExportarError(marca[1] or "La página no pudo dibujar el carrusel.")
                slides = pagina.query_selector_all(".slide-export")
                if not slides:
                    raise ExportarError("La página no tiene slides para exportar.")
                return [s.screenshot(type="png") for s in slides]
            finally:
                navegador.close()
    except ErrorPlaywright as exc:  # navegador ausente, tiempo agotado, página caída
        raise ExportarError(f"No se pudo abrir el carrusel para exportarlo: {exc.message.splitlines()[0]}") from exc


def armar_zip(pngs: Sequence[bytes], nombre: str) -> bytes:
    """ZIP con `nombre-01.png`, `nombre-02.png`… (el orden del carrusel)."""
    salida = io.BytesIO()
    with zipfile.ZipFile(salida, "w", zipfile.ZIP_DEFLATED) as zf:
        for n, png in enumerate(pngs, start=1):
            zf.writestr(f"{nombre}-{n:02d}.png", png)
    return salida.getvalue()


# Lo que exige cada plataforma para un carrusel (2026-12): Instagram, de 2 a 20 imágenes, 4:5 hasta 1080×1350;
# LinkedIn, un documento PDF de hasta 300 páginas y 100 MB (4:5 se ve a pantalla completa en el móvil).
SLIDES_MIN, SLIDES_MAX = 2, 20


def comprobar_slides(pngs: Sequence[bytes], poster: bool = False, escala: int = 1) -> None:
    """Que se pueda subir sin fallas: cantidad de páginas (un carrusel de 2 a 20; un póster, una sola), tamaño exacto
    (1080×1350 por `escala`) y color RGB (sin transparencia)."""
    from PIL import Image

    if poster and len(pngs) != 1:
        raise ExportarError(f"Un póster es una sola página; salieron {len(pngs)}.")
    if not poster and not SLIDES_MIN <= len(pngs) <= SLIDES_MAX:
        raise ExportarError(f"Un carrusel lleva de {SLIDES_MIN} a {SLIDES_MAX} slides; este tiene {len(pngs)}.")
    ancho, alto = ANCHO * escala, ALTO * escala
    for n, png in enumerate(pngs, start=1):
        with Image.open(io.BytesIO(png)) as imagen:
            if imagen.size != (ancho, alto) or imagen.mode != "RGB":
                raise ExportarError(
                    f"El slide {n} salió de {imagen.size[0]}×{imagen.size[1]} ({imagen.mode}); tiene que ser {ancho}×{alto} RGB."
                )


def armar_pdf(pngs: Sequence[bytes], titulo: str = "Carrusel") -> bytes:
    """PDF de una página por slide, en 4:5 (1080×1350 a 96 ppp). Las imágenes van SIN pérdida (PNG): con JPEG el
    texto se veía con ruido al hacer zoom en LinkedIn. Lleva título: LinkedIn lo propone al subir el documento."""
    import pymupdf

    if not pngs:
        raise ExportarError("No hay slides para armar el PDF.")
    ancho_pt, alto_pt = ANCHO * 72 / 96, ALTO * 72 / 96
    with pymupdf.open() as doc:
        for png in pngs:
            pagina = doc.new_page(width=ancho_pt, height=alto_pt)
            pagina.insert_image(pagina.rect, stream=png)
        doc.set_metadata({"title": titulo, "creator": "MultiagentContentCreation"})
        return doc.tobytes(deflate=True, garbage=3)


# A4 en puntos (210×297 mm) y su margen (10 mm): el 4:5 del póster es más ancho que el A4, así que va a lo ancho,
# centrado, y quedan franjas blancas arriba y abajo para recortar (una imprenta no imprime al borde).
A4_PT = (595.28, 841.89)
MARGEN_A4_PT = 28.35


def armar_pdf_a4(png: bytes, titulo: str = "Póster") -> bytes:
    """PO1-c4: el póster en una hoja A4 vertical para imprimir: la imagen entera (sin recortar) centrada, sin pérdida."""
    import pymupdf

    ancho_hoja, alto_hoja = A4_PT
    ancho = ancho_hoja - 2 * MARGEN_A4_PT
    alto = ancho * ALTO / ANCHO
    y = (alto_hoja - alto) / 2
    with pymupdf.open() as doc:
        pagina = doc.new_page(width=ancho_hoja, height=alto_hoja)
        pagina.insert_image(pymupdf.Rect(MARGEN_A4_PT, y, MARGEN_A4_PT + ancho, y + alto), stream=png)
        doc.set_metadata({"title": titulo, "creator": "MultiagentContentCreation"})
        return doc.tobytes(deflate=True, garbage=3)
