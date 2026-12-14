"""P1 · Exportar el carrusel aprobado: cuándo se puede, el ZIP, el PDF y la ruta (sin abrir un navegador)."""
import io
import zipfile

import pymupdf
from fastapi.testclient import TestClient
from PIL import Image

from app.api import rutas
from app.main import app
from app.render.exportar import ExportarError, armar_pdf, armar_pdf_a4, armar_zip, comprobar_slides, motivo_no_exportable
from app.runs.registro import obtener_registro_runs


def _final(estado):
    return [{"tipo": "run_iniciada", "payload": {}}, {"tipo": "run_finalizada", "payload": {"estado_final": estado}}]


def _png(color):
    salida = io.BytesIO()
    Image.new("RGB", (1080, 1350), color).save(salida, "PNG")
    return salida.getvalue()


def test_solo_se_exporta_un_carrusel_aprobado():
    assert motivo_no_exportable(_final("aprobada")) is None
    assert motivo_no_exportable(_final("aprobada_con_advertencias")) is None
    assert motivo_no_exportable(_final("aprobada_sin_visto_bueno")) is None
    assert "rechazada" in motivo_no_exportable(_final("rechazada"))
    assert motivo_no_exportable(_final("requiere_humano"))
    assert "todavía no terminó" in motivo_no_exportable(_final("aprobada")[:1])


def test_el_zip_lleva_un_png_por_slide_en_orden():
    with zipfile.ZipFile(io.BytesIO(armar_zip([b"a", b"b"], "carrusel-run_1"))) as zf:
        assert zf.namelist() == ["carrusel-run_1-01.png", "carrusel-run_1-02.png"]
        assert zf.read("carrusel-run_1-02.png") == b"b"


def test_el_pdf_tiene_una_pagina_por_slide_con_la_proporcion_del_slide():
    with pymupdf.open(stream=armar_pdf([_png("red"), _png("blue")], "Mi carrusel"), filetype="pdf") as doc:
        assert doc.page_count == 2
        assert round(doc[0].rect.width / doc[0].rect.height, 3) == round(1080 / 1350, 3)
        assert doc.metadata["title"] == "Mi carrusel"
        # Sin pérdida: la imagen de la página no es un JPEG.
        assert doc.extract_image(doc[0].get_images()[0][0])["ext"] == "png"


def test_solo_pasan_slides_que_las_plataformas_aceptan():
    import pytest

    comprobar_slides([_png("red")] * 6)
    with pytest.raises(ExportarError, match="de 2 a 20"):
        comprobar_slides([_png("red")])
    chico = io.BytesIO()
    Image.new("RGB", (1080, 1080)).save(chico, "PNG")
    with pytest.raises(ExportarError, match="slide 2 salió de 1080×1080"):
        comprobar_slides([_png("red"), chico.getvalue()])
    transparente = io.BytesIO()
    Image.new("RGBA", (1080, 1350)).save(transparente, "PNG")
    with pytest.raises(ExportarError, match="RGBA"):
        comprobar_slides([_png("red"), transparente.getvalue()])


class _Ejecucion:
    def __init__(self, eventos):
        self.eventos = eventos


class _Registro:
    def __init__(self, runs):
        self.runs = runs

    def obtener(self, run_id):
        return self.runs.get(run_id)

    async def obtener_o_cargar(self, run_id):
        return self.runs.get(run_id)


def _cliente(runs):
    app.dependency_overrides[obtener_registro_runs] = lambda: _Registro(runs)
    return TestClient(app)


def test_la_ruta_rechaza_formato_run_inexistente_y_run_sin_aprobar():
    try:
        c = _cliente({"run_r": _Ejecucion(_final("rechazada"))})
        assert c.get("/api/runs/run_r/exportar?formato=gif").status_code == 422
        assert c.get("/api/runs/run_x/exportar").status_code == 404
        r = c.get("/api/runs/run_r/exportar")
        assert r.status_code == 409 and "aprobado" in r.json()["detail"]
    finally:
        app.dependency_overrides.clear()


def test_la_ruta_devuelve_el_zip_o_el_pdf_y_un_error_claro_si_la_pagina_falla(monkeypatch):
    monkeypatch.setattr(rutas, "capturar_slides", lambda url, run_id, cookies=None, escala=1: [_png("red")] * 6)
    try:
        c = _cliente({"run_a": _Ejecucion(_final("aprobada"))})
        r = c.get("/api/runs/run_a/exportar?formato=zip")
        assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
        assert 'filename="carrusel-run_a.zip"' in r.headers["content-disposition"]
        assert len(zipfile.ZipFile(io.BytesIO(r.content)).namelist()) == 6
        assert c.get("/api/runs/run_a/exportar?formato=pdf").content.startswith(b"%PDF")

        def falla(url, run_id, cookies=None, escala=1):
            raise ExportarError("Una foto del carrusel no se pudo cargar.")

        monkeypatch.setattr(rutas, "capturar_slides", falla)
        r = c.get("/api/runs/run_a/exportar")
        assert r.status_code == 502 and r.json()["detail"] == "Una foto del carrusel no se pudo cargar."
    finally:
        app.dependency_overrides.clear()


def _poster_final(estado):
    return [{"tipo": "run_iniciada", "payload": {"pieza": "poster"}},
            {"tipo": "run_finalizada", "payload": {"estado_final": estado}}]


def _png_escala(escala):
    salida = io.BytesIO()
    Image.new("RGB", (1080 * escala, 1350 * escala), "navy").save(salida, "PNG")
    return salida.getvalue()


def test_un_poster_es_una_sola_pagina_y_el_a4_va_al_doble():
    comprobar_slides([_png("red")], poster=True)
    comprobar_slides([_png_escala(2)], poster=True, escala=2)
    try:
        comprobar_slides([_png("red")] * 2, poster=True)
        raise AssertionError("dos páginas no son un póster")
    except ExportarError as exc:
        assert "una sola página" in str(exc)


def test_el_pdf_a4_centra_el_poster_entero_con_margen():
    with pymupdf.open(stream=armar_pdf_a4(_png_escala(2)), filetype="pdf") as doc:
        pagina = doc[0]
        assert round(pagina.rect.width) == 595 and round(pagina.rect.height) == 842
        caja = pagina.get_image_rects(pagina.get_images()[0][0])[0]
        assert abs(caja.width / caja.height - 1080 / 1350) < 0.001
        assert abs(caja.x0 - (pagina.rect.width - caja.x1)) < 0.01  # centrado a lo ancho
        assert abs(caja.y0 - (pagina.rect.height - caja.y1)) < 0.01  # y a lo alto


def test_la_ruta_del_poster_baja_png_pdf_y_a4_y_rechaza_el_zip(monkeypatch):
    pedidos = []

    def capturar(url, run_id, cookies=None, escala=1):
        pedidos.append(escala)
        return [_png_escala(escala)]

    monkeypatch.setattr(rutas, "capturar_slides", capturar)
    try:
        c = _cliente({"run_p": _Ejecucion(_poster_final("aprobada"))})
        r = c.get("/api/runs/run_p/exportar?formato=png")
        assert r.status_code == 200 and r.headers["content-type"] == "image/png"
        assert 'filename="poster-run_p.png"' in r.headers["content-disposition"]
        assert c.get("/api/runs/run_p/exportar?formato=pdf").content.startswith(b"%PDF")
        r = c.get("/api/runs/run_p/exportar?formato=pdf_a4")
        assert r.content.startswith(b"%PDF") and 'filename="poster-run_p-a4.pdf"' in r.headers["content-disposition"]
        assert pedidos == [1, 1, 2]
        r = c.get("/api/runs/run_p/exportar?formato=zip")
        assert r.status_code == 422 and "póster" in r.json()["detail"]
        c2 = _cliente({"run_c": _Ejecucion(_final("aprobada"))})
        assert c2.get("/api/runs/run_c/exportar?formato=png").status_code == 422
    finally:
        app.dependency_overrides.clear()
