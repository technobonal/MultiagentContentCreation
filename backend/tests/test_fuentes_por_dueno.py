"""SD1c-3 · Cada uno ve y usa solo sus fuentes; las de antes (carpeta de siempre) son del dueño legado."""
import pytest
from fastapi.testclient import TestClient

from app import config
from app.almacen.local import AlmacenLocal
from app.cuentas import Cuentas, carpeta_fuentes_de
from app.fuentes.cargador_fuente import FuenteError, cargar_fuente
from app.main import app


@pytest.fixture
def entorno(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "frank@ejemplo.com")
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path / "fuentes")
    (tmp_path / "fuentes").mkdir()
    (tmp_path / "fuentes" / "vieja.md").write_text("# Una fuente de antes\n\nTexto de la fuente.", encoding="utf-8")
    cuentas = Cuentas(AlmacenLocal(config.ALMACEN_DIR))
    usuarios = {n: cuentas.crear_usuario(f"{n}@ejemplo.com", n, "clave de prueba 1") for n in ("ana", "beto", "frank")}

    def cliente_de(nombre):
        c = TestClient(app)
        assert c.post("/api/sesion", json={"email": f"{nombre}@ejemplo.com", "clave": "clave de prueba 1"}).status_code == 200
        return c

    return usuarios, cliente_de


def _nombres(cliente):
    return [f["nombre"] for f in cliente.get("/api/fuentes").json()["fuentes"]]


def test_cada_uno_sube_y_ve_solo_sus_fuentes(entorno):
    usuarios, cliente_de = entorno
    ana, beto, frank = cliente_de("ana"), cliente_de("beto"), cliente_de("frank")
    r = ana.post("/api/fuentes?nombre=folleto.md", content=b"# Folleto de Ana\n\nTexto privado de Ana.")
    assert r.status_code == 201
    assert _nombres(ana) == ["folleto.md"]
    assert _nombres(beto) == []
    assert _nombres(frank) == ["vieja.md"]  # la carpeta de siempre (y no la de Ana, que está adentro)
    # El archivo de Ana vive en su carpeta: Beto no lo puede cargar por su nombre.
    assert cargar_fuente("folleto.md", carpeta_fuentes_de(usuarios["ana"].id)).referencia == "folleto.md"
    with pytest.raises(FuenteError):
        cargar_fuente("folleto.md", carpeta_fuentes_de(usuarios["beto"].id))
    with pytest.raises(FuenteError):
        cargar_fuente("vieja.md", carpeta_fuentes_de(usuarios["ana"].id))


def test_sin_cuentas_la_carpeta_es_la_de_siempre(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path)
    assert carpeta_fuentes_de("u_cualquiera") == tmp_path
