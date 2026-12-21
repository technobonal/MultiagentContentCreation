"""SD1f-3 · Fotos propias: validar de verdad (firma + Pillow), topes, no pisar, medir y las rutas /api/fotos."""

import io

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import config
from app.fuentes.cargador_fuente import FuenteError
from app.fuentes.fotos import guardar_foto, limpiar_nombre_foto, listar_fotos, ruta_foto
from app.main import app

cliente = TestClient(app)


def _imagen(formato: str = "PNG", tam: tuple[int, int] = (40, 30)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", tam, (200, 50, 120)).save(buf, format=formato)
    return buf.getvalue()


@pytest.fixture
def carpeta(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path)
    return tmp_path


def test_limpia_el_nombre_y_rechaza_otras_extensiones():
    assert limpiar_nombre_foto("../a/Mi Foto.JPEG") == "Mi Foto.jpeg"
    with pytest.raises(FuenteError):
        limpiar_nombre_foto("foto.gif")


def test_guarda_mide_y_no_pisa(tmp_path):
    datos = _imagen("PNG", (1200, 800))
    assert guardar_foto("perfil.png", datos, tmp_path) == {"nombre": "perfil.png", "bytes": len(datos), "ancho": 1200, "alto": 800, "vence": None}
    assert guardar_foto("perfil.png", datos, tmp_path)["nombre"] == "perfil (2).png"
    assert [f["nombre"] for f in listar_fotos(tmp_path)] in (["perfil (2).png", "perfil.png"], ["perfil.png", "perfil (2).png"])


def test_rechaza_contenido_falso_corrupto_y_excesos(tmp_path, monkeypatch):
    with pytest.raises(FuenteError, match="no coincide"):
        guardar_foto("x.png", _imagen("JPEG"), tmp_path)  # un JPG con extensión .png
    with pytest.raises(FuenteError, match="no es una foto"):
        guardar_foto("x.png", b"\x89PNG\r\n\x1a\n" + b"basura", tmp_path)
    monkeypatch.setattr(config, "FOTO_MAX_PIXELES", 100)
    with pytest.raises(FuenteError, match="píxeles"):
        guardar_foto("x.jpg", _imagen("JPEG", (20, 20)), tmp_path)
    monkeypatch.setattr(config, "FOTO_MAX_BYTES", 10)
    with pytest.raises(FuenteError, match="pesa"):
        guardar_foto("x.jpg", _imagen("JPEG"), tmp_path)
    assert listar_fotos(tmp_path) == []


def test_ruta_foto_no_acepta_rutas_raras(tmp_path):
    guardar_foto("a.png", _imagen(), tmp_path)
    assert ruta_foto(tmp_path, "a.png")[1] == "image/png"
    assert ruta_foto(tmp_path, "../a.png") is None and ruta_foto(tmp_path, "nada.png") is None


def test_rutas_subir_listar_y_ver(carpeta):
    datos = _imagen("JPEG", (64, 48))
    r = cliente.post("/api/fotos", params={"nombre": "equipo.jpg"}, content=datos)
    assert r.status_code == 201 and r.json()["ancho"] == 64
    assert [f["nombre"] for f in cliente.get("/api/fotos").json()["fotos"]] == ["equipo.jpg"]
    foto = cliente.get("/api/fotos/equipo.jpg")
    assert foto.status_code == 200 and foto.headers["content-type"] == "image/jpeg" and foto.content == datos
    assert cliente.get("/api/fotos/otra.jpg").status_code == 404
    # Las fotos no aparecen como fuentes (viven en su subcarpeta).
    assert cliente.get("/api/fuentes").json()["fuentes"] == []


def test_ruta_subir_rechaza_con_motivos(carpeta, monkeypatch):
    r = cliente.post("/api/fotos", params={"nombre": "x.gif"}, content=b"GIF89a")
    assert r.status_code == 422 and ".jpg" in r.json()["motivos"][0]
    monkeypatch.setattr(config, "FOTO_MAX_BYTES", 3)
    assert cliente.post("/api/fotos", params={"nombre": "x.png"}, content=b"12345").status_code == 413


def test_ruta_borrar_foto(carpeta):
    cliente.post("/api/fotos", params={"nombre": "equipo.jpg"}, content=_imagen("JPEG"))
    assert cliente.delete("/api/fotos/equipo.jpg").status_code == 204
    assert cliente.get("/api/fotos").json()["fotos"] == []
    assert cliente.delete("/api/fotos/equipo.jpg").status_code == 404
    assert cliente.delete("/api/fotos/..%2Fsalud.pdf").status_code == 404


def test_miniatura_achica_cachea_y_se_borra_con_la_foto(carpeta):
    cliente.post("/api/fotos", params={"nombre": "grande.png"}, content=_imagen("PNG", (1000, 500)))
    r = cliente.get("/api/fotos/grande.png", params={"ancho": 320})
    assert r.status_code == 200 and r.headers["content-type"] == "image/jpeg"
    with Image.open(io.BytesIO(r.content)) as img:
        assert img.size == (320, 160)
    cache = carpeta / "fotos" / ".miniaturas" / "320" / "grande.png.jpg"
    assert cache.is_file()
    assert cliente.get("/api/fotos/grande.png", params={"ancho": 999}).status_code == 404  # tamaño no permitido
    assert [f["nombre"] for f in cliente.get("/api/fotos").json()["fotos"]] == ["grande.png"]  # la caché no se lista
    assert cliente.delete("/api/fotos/grande.png").status_code == 204
    assert not cache.exists()
