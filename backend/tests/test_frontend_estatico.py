"""S1: el backend sirve la página compilada en «/» sin tapar las rutas /api."""

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import montar_frontend


def test_sin_carpeta_no_monta_nada(tmp_path):
    assert montar_frontend(FastAPI(), tmp_path / "no_existe") is False


def test_sirve_index_y_archivos_pero_api_gana(tmp_path):
    (tmp_path / "index.html").write_text("<h1>hola</h1>", encoding="utf-8")
    (tmp_path / "app.js").write_text("// js", encoding="utf-8")
    (tmp_path / "assets").mkdir()
    (tmp_path / "assets" / "x.css").write_text("a{}", encoding="utf-8")
    (tmp_path / "plantillas").mkdir()
    (tmp_path / "plantillas" / "t.svg").write_text("<svg/>", encoding="utf-8")
    app = FastAPI()

    @app.get("/api/ping")
    def ping():
        return {"ok": True}

    @app.post("/api/runs")
    def crear():
        return {}

    assert montar_frontend(app, tmp_path) is True
    c = TestClient(app)
    assert "hola" in c.get("/").text
    assert c.get("/app.js").text == "// js"
    assert c.get("/assets/x.css").text == "a{}"
    assert c.get("/api/ping").json() == {"ok": True}
    assert c.get("/api/runs").status_code == 405  # la página no tapa la API
    assert c.get("/no-existe").status_code == 404
    # Sin huella en el nombre se revalida (index, plantillas); los bundles de assets/ pueden quedar en caché.
    assert c.get("/").headers.get("cache-control") == "no-cache"
    assert c.get("/app.js").headers.get("cache-control") == "no-cache"
    assert c.get("/plantillas/t.svg").headers.get("cache-control") == "no-cache"
    assert "cache-control" not in c.get("/assets/x.css").headers
