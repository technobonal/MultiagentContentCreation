"""Biblioteca de fuentes (P2): limpiar nombres, guardar sin pisar, topes, y las rutas /api/fuentes y /api/plantillas."""

import pytest
from fastapi.testclient import TestClient

from app import config
from app.fuentes.biblioteca import guardar_fuente, limpiar_nombre, listar_fuentes
from app.fuentes.cargador_fuente import FuenteError
from app.main import app

cliente = TestClient(app)


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path)
    return tmp_path


@pytest.mark.parametrize("entrada, esperado", [
    ("guia.md", "guia.md"),
    ("..\\..\\secreto.txt", "secreto.txt"),
    ("../a/b/Informe Anual.PDF", "Informe Anual.pdf"),
    ("acción<>|?*.md", "acción_____.md"),
])
def test_limpiar_nombre_quita_rutas_y_caracteres_raros(entrada, esperado):
    assert limpiar_nombre(entrada) == esperado


@pytest.mark.parametrize("entrada", ["foto.png", "sin_extension", "...md", ".md"])
def test_limpiar_nombre_rechaza_extension_o_nombre_vacio(entrada):
    with pytest.raises(FuenteError):
        limpiar_nombre(entrada)


def test_guardar_no_pisa_y_numera(carpeta):
    assert guardar_fuente("nota.md", b"uno", carpeta) == "nota.md"
    assert guardar_fuente("nota.md", b"dos", carpeta) == "nota (2).md"
    assert guardar_fuente("nota.md", b"tres", carpeta) == "nota (3).md"
    assert (carpeta / "nota.md").read_bytes() == b"uno"
    assert not list(carpeta.glob(".*subiendo"))  # no quedan temporales


def test_guardar_rechaza_vacio_pdf_falso_y_exceso(carpeta, monkeypatch):
    with pytest.raises(FuenteError, match="vacío"):
        guardar_fuente("a.md", b"", carpeta)
    with pytest.raises(FuenteError, match="PDF"):
        guardar_fuente("a.pdf", b"hola", carpeta)
    monkeypatch.setattr(config, "FUENTE_MAX_BYTES", 4)
    with pytest.raises(FuenteError, match="máximo"):
        guardar_fuente("a.txt", b"12345", carpeta)
    assert list(carpeta.iterdir()) == []


def test_listar_solo_fuentes_validas(carpeta):
    (carpeta / "a.md").write_text("x", encoding="utf-8")
    (carpeta / "b.pdf").write_bytes(b"%PDF-1.4")
    (carpeta / "foto.png").write_bytes(b"x")
    (carpeta / ".oculto.md").write_text("x", encoding="utf-8")
    nombres = {f["nombre"]: f["tipo"] for f in listar_fuentes(carpeta)}
    assert nombres == {"a.md": "md", "b.pdf": "pdf"}


def test_rutas_subir_y_listar(carpeta):
    r = cliente.post("/api/fuentes", params={"nombre": "guía.md"}, content="# Hola".encode())
    assert r.status_code == 201 and r.json() == {"nombre": "guía.md"}
    lista = cliente.get("/api/fuentes").json()["fuentes"]
    assert [f["nombre"] for f in lista] == ["guía.md"]


def test_ruta_subir_rechaza_con_motivos(carpeta, monkeypatch):
    r = cliente.post("/api/fuentes", params={"nombre": "x.exe"}, content=b"MZ")
    assert r.status_code == 422 and "Extensión" in r.json()["motivos"][0]
    monkeypatch.setattr(config, "FUENTE_MAX_BYTES", 3)
    r = cliente.post("/api/fuentes", params={"nombre": "x.md"}, content=b"12345")
    assert r.status_code == 413


def test_ruta_plantillas_lista_el_catalogo():
    plantillas = cliente.get("/api/plantillas").json()["plantillas"]
    ids = {p["id"] for p in plantillas}
    assert "ig_carrusel_pasos_oscuro_6slides" in ids
    carruseles = [p for p in plantillas if p["formato"] == "carrusel_1080x1350"]
    assert all(p["num_slides"] == 6 and isinstance(p["fondos"], list) for p in carruseles)
    # PO1: el póster es una página y se distingue por su formato.
    poster = next(p for p in plantillas if p["id"] == "poster_foto_titulo_4x5")
    assert poster["formato"] == "poster_4x5" and poster["num_slides"] == 1
    assert poster["huecos"] == [{"slide": 1, "rol": "poster"}]
    geo = next(p for p in plantillas if "geometrica" in p["id"])
    assert [v["id"] for v in geo["variantes"]] == ["aurora", "solar", "bioma"]
    assert geo["variantes"][0]["colores"][0] == "#FF4D9D" and geo["variantes"][1]["colores"][0] == "#FF7A3D"
    assert [c["id"] for c in geo["composiciones"]] == ["a", "b"]
