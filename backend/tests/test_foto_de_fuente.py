"""Elegir fotos distintas de un PDF para los huecos de la plantilla: PDFs en memoria y un OCR falso."""
import asyncio
import io
import json
import re
from pathlib import Path
from types import SimpleNamespace

import pymupdf
import pytest
from PIL import Image

from app.agentes.foto_de_fuente import Hueco, fotos_de_pdf, huecos_de_ficha, preparar_fotos

RAIZ = Path(__file__).resolve().parents[2]
H_PRODUCTO = Hueco(2, "imagen_producto", 920, 422)
H_CIERRE = Hueco(5, "imagen_cierre", 920, 300)
H_PORTADA = Hueco(1, "imagen_portada", 920, 280)


def jpeg(ancho=1600, alto=1000, ruido=True, sal=0) -> bytes:
    """Imagen con detalle (ruido) o lisa; `sal` cambia el contenido para que dos imágenes no sean idénticas."""
    # Ruido en bloques de 16 px: tiene detalle que sobrevive a la miniatura (el ruido fino se promedia y parece liso).
    bloques = Image.effect_noise((ancho // 16, alto // 16), 70 + sal).resize((ancho, alto), Image.NEAREST)
    im = bloques.convert("RGB") if ruido else Image.new("RGB", (ancho, alto), (10, 20, 30))
    b = io.BytesIO()
    im.save(b, "JPEG")
    return b.getvalue()


def pdf(paginas: list[tuple[bytes, "pymupdf.Rect | None"]]) -> bytes:
    """Un PDF con una imagen por página; rect None = la página entera."""
    doc = pymupdf.open()
    for datos, rect in paginas:
        pagina = doc.new_page()
        pagina.insert_image(pagina.rect, stream=datos, keep_proportion=False) if rect is None else pagina.insert_image(rect, stream=datos, keep_proportion=False)
    return doc.tobytes()


def sin_texto(imagen):
    return []


RECT = pymupdf.Rect(50, 50, 450, 300)


def test_una_foto_embebida_se_recorta_a_la_proporcion_de_su_hueco():
    fotos = fotos_de_pdf(pdf([(jpeg(), RECT)]), [H_PRODUCTO], sin_texto)
    foto = fotos["imagen_producto"]
    im = Image.open(io.BytesIO(foto.datos))
    assert foto.pagina == 1 and foto.mime == "image/jpeg" and im.width <= 920
    assert abs(im.width / im.height - H_PRODUCTO.proporcion) < 0.1 and "página 1" in foto.texto_alternativo


def test_cada_hueco_recibe_una_foto_distinta_y_los_huecos_sobrantes_quedan_vacios():
    datos = pdf([(jpeg(sal=i * 5), RECT) for i in range(2)])  # dos imágenes distintas
    fotos = fotos_de_pdf(datos, [H_PORTADA, H_PRODUCTO, H_CIERRE], sin_texto)
    assert len(fotos) == 2  # tres huecos, dos imágenes: una queda vacía
    assert {f.pagina for f in fotos.values()} == {1, 2}  # nunca la misma página dos veces


def test_los_huecos_mas_grandes_eligen_primero_y_se_llevan_la_foto_mas_grande():
    chica, grande = jpeg(1000, 600), jpeg(1600, 900, sal=9)  # F2: ninguna se agranda (920 px de hueco)
    datos = pdf([(chica, RECT), (grande, pymupdf.Rect(20, 20, 560, 330))])
    fotos = fotos_de_pdf(datos, [H_CIERRE, H_PRODUCTO], sin_texto)
    assert fotos["imagen_producto"].pagina == 2  # el hueco de 920×422 se queda con la imagen grande
    assert fotos["imagen_cierre"].pagina == 1


def test_un_fondo_liso_no_sirve_y_un_pdf_sin_imagenes_no_da_fotos():
    assert fotos_de_pdf(pdf([(jpeg(ruido=False), None)]), [H_PRODUCTO], sin_texto) == {}
    doc = pymupdf.open()
    doc.new_page().insert_text((50, 50), "solo texto")
    assert fotos_de_pdf(doc.tobytes(), [H_PRODUCTO], sin_texto) == {}
    assert fotos_de_pdf(pdf([(jpeg(), RECT)]), [], sin_texto) == {}


def test_en_una_pagina_escaneada_el_recorte_evita_el_texto_que_lee_el_ocr():
    pedidos = []

    def motor(imagen):
        pedidos.append(imagen.shape)
        h, w = imagen.shape[:2]
        return [([(0, 0), (w * 0.5, 0), (w * 0.5, h), (0, h)], "texto")]  # la mitad izquierda es texto

    # 2400 px: la mitad sin texto (1200 px) alcanza para el hueco de 920 sin agrandarla.
    fotos = fotos_de_pdf(pdf([(jpeg(2400, 1500), None)]), [H_PRODUCTO], motor)
    assert pedidos and "imagen_producto" in fotos


def test_solo_se_miran_las_primeras_paginas():
    datos = pdf([(jpeg(sal=i * 5), RECT) for i in range(3)])
    fotos = fotos_de_pdf(datos, [H_PORTADA, H_PRODUCTO, H_CIERRE], sin_texto, max_paginas=1)
    assert len(fotos) == 1 and next(iter(fotos.values())).pagina == 1


def test_preparar_fotos_ignora_fuentes_que_no_son_pdf_o_no_existen(tmp_path):
    assert asyncio.run(preparar_fotos(SimpleNamespace(referencia="guia.md"), [H_PRODUCTO], carpeta=tmp_path)) == {}
    assert asyncio.run(preparar_fotos(SimpleNamespace(referencia="falta.pdf"), [H_PRODUCTO], carpeta=tmp_path)) == {}


def test_preparar_fotos_lee_el_pdf_de_la_carpeta(tmp_path):
    (tmp_path / "folleto.pdf").write_bytes(pdf([(jpeg(), RECT)]))
    fotos = asyncio.run(preparar_fotos(SimpleNamespace(referencia="folleto.pdf"), [H_PRODUCTO], carpeta=tmp_path, motor_ocr=sin_texto))
    assert fotos["imagen_producto"].pagina == 1


def test_huecos_de_ficha_toma_los_campos_de_imagen_con_hueco_en_orden_de_slide():
    ficha = {"slides": [
        {"numero": 1, "campos": [{"nombre": "{{titulo}}", "tipo": "texto"},
                                 {"nombre": "{{imagen_portada}}", "tipo": "imagen", "hueco": {"ancho": 920, "alto": 280}}]},
        {"numero": 2, "campos": [{"nombre": "{{imagen_sin_hueco}}", "tipo": "imagen"},
                                 {"nombre": "{{imagen_producto}}", "tipo": "imagen", "hueco": {"ancho": 640, "alto": 500}}]},
    ]}
    assert huecos_de_ficha(ficha) == [Hueco(1, "imagen_portada", 920, 280), Hueco(2, "imagen_producto", 640, 500)]


PLANTILLAS = sorted(p.name for p in (RAIZ / "templates" / "catalog").iterdir() if (p / "card.json").is_file())


@pytest.mark.parametrize("plantilla", PLANTILLAS)
def test_los_huecos_de_cada_ficha_coinciden_con_los_de_su_plantilla_svg(plantilla):
    """Si alguien cambia un hueco del SVG sin tocar la ficha (o al revés), las fotos saldrían con otra proporción."""
    carpeta = RAIZ / "templates" / "catalog" / plantilla
    ficha = json.loads((carpeta / "card.json").read_text(encoding="utf-8"))
    svg = (carpeta / "template.svg").read_text(encoding="utf-8")
    patron = r'<g id="[^"]+" class="hueco-imagen" data-campo="\{\{(\w+)\}\}"[^>]*>.*?<image[^>]*width="(\d+)" height="(\d+)"'
    en_svg = {m.group(1): (int(m.group(2)), int(m.group(3))) for m in re.finditer(patron, svg, re.S)}
    en_ficha = {h.campo: (h.ancho, h.alto) for h in huecos_de_ficha(ficha)}
    assert en_ficha == en_svg
    # Todo campo de imagen del catálogo declara su hueco.
    assert len(en_ficha) == sum(c["tipo"] == "imagen" for s in ficha["slides"] for c in s["campos"])


# --- Fotografía: no cortar cabezas -------------------------------------------------------------------

CARA = (0.45, 0.20, 0.55, 0.45)


def test_la_foto_con_cara_abarca_la_cabeza_y_no_va_al_hueco_donde_no_cabe():
    muy_ancho = Hueco(1, "imagen_portada", 920, 100)  # una tira: la cabeza no entra
    cuadrado = Hueco(5, "imagen_cierre", 520, 520)
    datos = pdf([(jpeg(1600, 1000), RECT)])
    fotos = fotos_de_pdf(datos, [muy_ancho, cuadrado], sin_texto, detector=lambda _: [CARA])
    assert list(fotos) == ["imagen_cierre"]  # la tira queda vacía en vez de decapitar a la persona
    # Sin cara, la misma imagen se la lleva el hueco más grande, sea cual sea.
    assert fotos_de_pdf(datos, [muy_ancho], sin_texto, detector=lambda _: []) != {}


def test_el_hueco_donde_no_cabe_la_cara_recibe_otra_foto():
    datos = pdf([(jpeg(1600, 1000), RECT), (jpeg(1500, 900, sal=9), RECT)])
    con_cara = []

    def detector(bytes_imagen):
        con_cara.append(1)
        return [CARA] if len(con_cara) == 1 else []  # solo la primera imagen tiene una cara

    ancho = Hueco(1, "imagen_portada", 920, 100)
    fotos = fotos_de_pdf(datos, [ancho], sin_texto, detector=detector)
    assert fotos["imagen_portada"].pagina == 2
    assert len(con_cara) == 2  # se busca una vez por imagen


def test_si_el_detector_falla_las_fotos_siguen_saliendo():
    def roto(_):
        raise RuntimeError("sin modelo")

    assert "imagen_producto" in fotos_de_pdf(pdf([(jpeg(), RECT)]), [H_PRODUCTO], sin_texto, detector=roto)


# --- F2 / F3: tema, adornos, no agrandar y variantes del hueco ---

def foto_con_tema(ancho=1800, alto=1200, sal=0) -> bytes:
    """Un «edificio»: una franja vertical con detalle en el centro, sobre un cielo liso (el tema es alto y angosto)."""
    cielo = Image.new("RGB", (ancho, alto), (90, 140, 200))
    torre = Image.effect_noise((ancho // 4 // 16, alto // 16), 80 + sal).resize((ancho // 4, alto), Image.NEAREST)
    cielo.paste(torre.convert("RGB"), (ancho * 3 // 8, 0))
    b = io.BytesIO()
    cielo.save(b, "JPEG")
    return b.getvalue()


def desenfocado(ancho=1800, alto=1200) -> bytes:
    """Un adorno: degradado suave con un par de líneas finas (poco detalle)."""
    im = Image.linear_gradient("L").resize((ancho, alto)).convert("RGB")
    from PIL import ImageDraw

    d = ImageDraw.Draw(im)
    d.line([(0, alto // 2), (ancho, alto // 2)], fill=(200, 200, 200), width=2)
    b = io.BytesIO()
    im.save(b, "JPEG")
    return b.getvalue()


from app.agentes.foto_de_fuente import Disposicion  # noqa: E402

TIRA = Hueco(3, "imagen_apoyo_3", 920, 250)
TIRA_CON_DISPOSICIONES = Hueco(3, "imagen_apoyo_3", 920, 250, 1.0, (Disposicion("media", 920, 520, 0.08), Disposicion("alta", 920, 620, 0.15)))


def test_un_adorno_desenfocado_no_cuenta_como_foto():
    assert fotos_de_pdf(pdf([(desenfocado(), RECT)]), [H_PRODUCTO], sin_texto) == {}


def test_una_imagen_mas_chica_que_el_hueco_no_se_agranda():
    assert fotos_de_pdf(pdf([(jpeg(600, 400), RECT)]), [H_PRODUCTO], sin_texto) == {}


def test_un_tema_alto_no_se_corta_en_una_tira_sin_variantes():
    """Un edificio alto en una tira de 920×250 perdería la mayor parte: el hueco queda vacío antes que mal cortado."""
    assert fotos_de_pdf(pdf([(foto_con_tema(alto=1500), RECT)]), [TIRA], sin_texto) == {}


def test_con_variantes_se_elige_la_que_muestra_el_tema_entero():
    fotos = fotos_de_pdf(pdf([(foto_con_tema(), RECT)]), [TIRA_CON_DISPOSICIONES], sin_texto)
    foto = fotos["imagen_apoyo_3"]
    assert foto.disposicion in {"media", "alta"} and foto.cobertura >= 0.55
    im = Image.open(io.BytesIO(foto.datos))
    alto_variante = {"media": 520, "alta": 620}[foto.disposicion]
    assert abs(im.width / im.height - 920 / alto_variante) < 0.1


def test_en_una_textura_pareja_gana_la_disposicion_de_la_plantilla():
    """Sin tema concentrado no hay nada que salvar: se queda la tira (más texto) en vez de una variante."""
    fotos = fotos_de_pdf(pdf([(jpeg(1800, 1200), RECT)]), [TIRA_CON_DISPOSICIONES], sin_texto)
    assert fotos["imagen_apoyo_3"].disposicion == "base"


def test_huecos_de_ficha_lee_las_disposiciones():
    ficha = {"slides": [{"numero": 3, "campos": [{
        "nombre": "{{imagen_apoyo_3}}", "tipo": "imagen", "hueco": {"ancho": 920, "alto": 250},
        "disposiciones": [{"id": "media", "castigo": 0.08, "hueco": {"ancho": 920, "alto": 520}, "elementos": []}],
    }]}]}
    (hueco,) = huecos_de_ficha(ficha)
    assert [d.id for d in hueco.disposiciones()] == ["base", "media"]
    assert hueco.disposiciones()[1].proporcion == 920 / 520


# ---------------------------- F5b: la mejor combinación para todo el carrusel ----------------------------

def test_la_asignacion_mira_el_carrusel_entero_y_no_hueco_por_hueco():
    """Antes el hueco más grande elegía primero y se llevaba la foto que el gancho necesitaba (run_c1eea251)."""
    from app.agentes.foto_de_fuente import FotoPreparada, _mejor_asignacion

    foto = FotoPreparada(b"x", "image/jpeg", 1, "alt")
    # Hueco 0 = gancho, hueco 1 = cierre (más grande). «cara» le sirve a los dos; «edificio», solo al cierre.
    opciones = {(0, "cara"): (1.0, 900, foto), (1, "cara"): (0.8, 900, foto), (1, "edificio"): (0.6, 900, foto)}
    assert _mejor_asignacion(2, ["cara", "edificio"], opciones) == {0: "cara", 1: "edificio"}


def test_la_asignacion_deja_un_hueco_vacio_si_no_hay_foto_que_le_sirva():
    from app.agentes.foto_de_fuente import FotoPreparada, _mejor_asignacion

    foto = FotoPreparada(b"x", "image/jpeg", 1, "alt")
    assert _mejor_asignacion(3, ["a"], {(1, "a"): (0.5, 900, foto)}) == {1: "a"}
    assert _mejor_asignacion(2, [], {}) == {}


def test_un_recorte_un_poco_mas_chico_se_agranda_hasta_un_8_por_ciento():
    """F5b: un recorte de ~864 px para un hueco de 920 (×1,065) ahora sirve; uno de 600 sigue sin servir."""
    assert fotos_de_pdf(pdf([(jpeg(870, 580), RECT)]), [H_PRODUCTO], sin_texto) != {}
    assert fotos_de_pdf(pdf([(jpeg(600, 400), RECT)]), [H_PRODUCTO], sin_texto) == {}
