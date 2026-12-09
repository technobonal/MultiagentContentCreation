"""P1 · Exportar el carrusel aprobado: cuándo se puede, el ZIP, el PDF y la ruta (sin abrir un navegador)."""
import io
import zipfile

import pymupdf
from fastapi.testclient import TestClient
from PIL import Image

from app.api import rutas
from app.main import app
from app.render.exportar import ExportarError, armar_pdf, armar_zip, comprobar_slides, motivo_no_exportable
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
    monkeypatch.setattr(rutas, "capturar_slides", lambda url, run_id, cookies=None: [_png("red")] * 6)
    try:
        c = _cliente({"run_a": _Ejecucion(_final("aprobada"))})
        r = c.get("/api/runs/run_a/exportar?formato=zip")
        assert r.status_code == 200 and r.headers["content-type"] == "application/zip"
        assert 'filename="carrusel-run_a.zip"' in r.headers["content-disposition"]
        assert len(zipfile.ZipFile(io.BytesIO(r.content)).namelist()) == 6
        assert c.get("/api/runs/run_a/exportar?formato=pdf").content.startswith(b"%PDF")

        def falla(url, run_id, cookies=None):
            raise ExportarError("Una foto del carrusel no se pudo cargar.")

        monkeypatch.setattr(rutas, "capturar_slides", falla)
        r = c.get("/api/runs/run_a/exportar")
        assert r.status_code == 502 and r.json()["detail"] == "Una foto del carrusel no se pudo cargar."
    finally:
        app.dependency_overrides.clear()
