"""RV3k · Fotos (del PDF o propias) para el Reel pedido después, desde una pieza ya aprobada."""

import asyncio
import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app.agentes.foto_de_fuente import FotoPreparada
from app.api import video
from app.main import app
from app.runs.fotos_reel_pedido import preparar, validar_pedido
from app.runs.registro import Ejecucion, obtener_registro_runs

APROBADO = [
    {"tipo": "run_iniciada", "slide": None, "payload": {"idioma_salida": "es", "fuente": {"atribucion": "Guía"}}},
    {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "titulo", "texto": "Eventos"}},
    {"tipo": "run_finalizada", "slide": None, "payload": {"estado_final": "aprobada"}},
]


def _jpg(color, tam=(900, 1600)) -> bytes:
    salida = io.BytesIO()
    Image.new("RGB", tam, color).save(salida, "JPEG")
    return salida.getvalue()


class _Run(Ejecucion):
    """Una ejecución de verdad (imágenes, topes, guardado), sin lanzar ningún agente."""

    def __init__(self, referencia="folleto.pdf", eventos=APROBADO):
        super().__init__("run_a", {"fuente": {"referencia": referencia, "licencia_fotos": "Cedidas"}}, None, "real")
        self.eventos = list(eventos)


@pytest.fixture
def carpeta(tmp_path):
    (tmp_path / "fotos").mkdir()
    (tmp_path / "folleto.pdf").write_bytes(b"%PDF-")
    (tmp_path / "fotos" / "sala.jpg").write_bytes(_jpg("red"))
    (tmp_path / "fotos" / "equipo.jpg").write_bytes(_jpg("blue"))
    return tmp_path


async def _pdf(fuente, huecos, carpeta=None):
    assert fuente.referencia == "folleto.pdf"
    return {h.campo: FotoPreparada(_jpg("green", (72, 90 + h.slide)), "image/jpeg", 1, f"Página {h.slide}") for h in huecos}


def test_las_mias_van_en_su_escena_y_no_tocan_los_eventos(carpeta):
    run = _Run()
    fotos = asyncio.run(preparar(run, {"origen": "mias", "escenas": 4, "propias": [{"escena": 3, "archivo": "sala.jpg"}]}, carpeta))
    assert list(fotos) == [3]
    datos, mime = run.obtener_imagen(fotos[3]["src"].rsplit("/", 1)[1])
    assert mime == "image/jpeg" and Image.open(io.BytesIO(datos)).size == (720, 1280)
    assert run.eventos == APROBADO


def test_el_pdf_llena_las_escenas_que_no_tienen_una_mia(carpeta):
    cuerpo = {"origen": "pdf", "escenas": 3, "licencia": "Cedidas", "propias": [{"escena": 2, "archivo": "sala.jpg"}]}
    fotos = asyncio.run(preparar(_Run(), cuerpo, carpeta, _pdf))
    assert [f["alt"] for f in fotos.values()] == ["Página 1", "Foto propia: sala", "Página 3"]


def test_cambiar_la_foto_cambia_la_url_y_reemplaza_la_anterior(carpeta):
    run = _Run()
    run.guardar_imagen("foto-1", _jpg("white"), "image/jpeg")  # la del póster: no se toca
    pedir = lambda archivo: asyncio.run(preparar(run, {"origen": "mias", "escenas": 4, "propias": [{"escena": 1, "archivo": archivo}]}, carpeta))[1]["src"]  # noqa: E731
    antes, despues = pedir("sala.jpg"), pedir("equipo.jpg")
    assert antes != despues
    assert run.obtener_imagen(antes.rsplit("/", 1)[1]) is None
    assert run.obtener_imagen("foto-1") is not None


def test_si_el_pdf_no_da_ninguna_queda_el_reel_anterior(carpeta):
    run = _Run()
    antes = asyncio.run(preparar(run, {"origen": "mias", "escenas": 4, "propias": [{"escena": 1, "archivo": "sala.jpg"}]}, carpeta))

    async def nada(*_a, **_k):
        return {}

    assert asyncio.run(preparar(run, {"origen": "pdf", "escenas": 4, "licencia": "Cedidas"}, carpeta, nada)) == {}
    assert run.obtener_imagen(antes[1]["src"].rsplit("/", 1)[1]) is not None


@pytest.mark.parametrize("cuerpo,motivo", [
    ({}, "de dónde salen"),
    ({"origen": "mias", "escenas": 4}, "al menos una"),
    ({"origen": "mias", "escenas": 99, "propias": []}, "escenas"),
    ({"origen": "mias", "escenas": 3, "propias": [{"escena": 4, "archivo": "sala.jpg"}]}, "escena distinta"),
    ({"origen": "mias", "escenas": 3, "propias": [{"escena": 1, "archivo": "sala.jpg"}, {"escena": 1, "archivo": "equipo.jpg"}]}, "escena distinta"),
    ({"origen": "mias", "escenas": 3, "propias": [{"escena": 1, "archivo": "../folleto.pdf"}]}, "No está la foto"),
    ({"origen": "pdf", "escenas": 3, "licencia": " "}, "licencia"),
])
def test_un_pedido_que_no_sirve_dice_por_que(carpeta, cuerpo, motivo):
    assert motivo in validar_pedido(cuerpo, _Run(), carpeta)[0]


def test_sin_pdf_guardado_no_se_ofrece(carpeta):
    pedido = {"origen": "pdf", "escenas": 3, "licencia": "Cedidas"}
    assert validar_pedido(pedido, _Run(), carpeta) == []
    assert validar_pedido({**pedido, "escenas": 6}, _Run(), carpeta) == []  # un carrusel sin CTA: portada y 5
    assert "ya no está guardado" in validar_pedido(pedido, _Run("otro.pdf"), carpeta)[0]
    assert "ya no está guardado" in validar_pedido(pedido, _Run("guia.md"), carpeta)[0]


def test_la_ruta_ofrece_y_prepara(carpeta, monkeypatch):
    runs = {"run_a": _Run(), "run_b": _Run(eventos=APROBADO[:2])}

    class _Registro:
        almacen = None  # solo memoria

        async def obtener_o_cargar(self, run_id):
            return runs.get(run_id)

    app.dependency_overrides[obtener_registro_runs] = _Registro
    monkeypatch.setattr(video, "carpeta_fuentes_de", lambda _dueno: carpeta)
    try:
        c = TestClient(app)
        assert c.get("/api/runs/run_a/video/fotos").json() == {"pdf": True, "licencia": "Cedidas"}
        pedido = {"origen": "mias", "escenas": 4, "propias": [{"escena": 1, "archivo": "sala.jpg"}]}
        r = c.post("/api/runs/run_a/video/fotos", json=pedido)
        assert r.status_code == 200 and c.get(r.json()["fotos"]["1"]["src"]).status_code == 200
        assert c.post("/api/runs/run_a/video/fotos", json={}).status_code == 422
        assert c.post("/api/runs/run_b/video/fotos", json=pedido).status_code == 409  # sin aprobar
        assert c.post("/api/runs/run_x/video/fotos", json=pedido).status_code == 404
        assert not video._preparando_fotos
    finally:
        app.dependency_overrides.clear()
