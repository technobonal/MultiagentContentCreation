"""SD2 (P2c-2) · Fuentes y fotos de los usuarios en la nube: copia temporal en el disco y vencimiento a los 20 días."""
import io
import os
import time
from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from test_almacen_oci import HOY, ErrorOCI, _nuevo

from app import almacen as modulo
from app import config
from app.almacen import copiar_a_oci
from app.almacen.local import AlmacenLocal
from app.cuentas import Cuentas, carpeta_fuentes_de
from app.fuentes import nube
from app.main import app


@pytest.fixture
def nube_falsa(monkeypatch, tmp_path):
    cliente, almacen = _nuevo()
    monkeypatch.setattr(modulo, "almacen_oci", lambda: almacen)
    monkeypatch.setattr(config, "ALMACEN", "oci")
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path / "fuentes")
    monkeypatch.setattr(config, "SUBIDAS_DIAS", 0)  # la fecha del cliente falso es fija; cada test prende el plazo
    monkeypatch.setattr(nube, "_al_dia", {})
    return cliente, almacen


def _png():
    b = io.BytesIO()
    Image.new("RGB", (400, 300), "red").save(b, "PNG")
    return b.getvalue()


def _otro_servidor(monkeypatch, tmp_path):
    """Como si arrancara en otra máquina: disco vacío y sin memoria."""
    monkeypatch.setattr(config, "SUBIDAS_TEMP_DIR", tmp_path / f"otro{time.monotonic_ns()}")
    monkeypatch.setattr(nube, "_al_dia", {})


def test_lo_subido_queda_en_la_nube_y_sobrevive_al_disco(nube_falsa, monkeypatch, tmp_path):
    cliente, _ = nube_falsa
    c = TestClient(app)
    nombre = "Guía de señales (año 1).md"
    assert c.post("/api/fuentes", params={"nombre": nombre}, content=b"# Hola\n\nTexto.").json() == {"nombre": nombre}
    assert c.post("/api/fotos?nombre=mi foto.png", content=_png()).status_code == 201
    assert set(cliente.objetos) == {f"fidalia/subidas/local/fuentes/{nombre}", "fidalia/subidas/local/fotos/mi foto.png"}
    assert not (tmp_path / "fuentes").exists()

    _otro_servidor(monkeypatch, tmp_path)
    assert [f["nombre"] for f in c.get("/api/fuentes").json()["fuentes"]] == [nombre]
    foto = c.get("/api/fotos").json()["fotos"][0]
    assert (foto["nombre"], foto["modificada"], foto["vence"]) == ("mi foto.png", int(HOY.timestamp()), None)
    assert c.get("/api/fotos/mi foto.png?ancho=160").status_code == 200
    assert c.delete("/api/fotos/mi foto.png").status_code == 204
    assert list(cliente.objetos) == [f"fidalia/subidas/local/fuentes/{nombre}"]


def test_si_la_nube_falla_no_dice_que_se_subio_ni_que_no_hay_nada(nube_falsa):
    cliente, _ = nube_falsa
    c = TestClient(app, raise_server_exceptions=False)
    cliente.falla = ErrorOCI(500, "X")
    assert c.get("/api/fuentes").status_code == 503  # nunca se vio la nube
    cliente.falla = None
    c.post("/api/fuentes?nombre=a.md", content=b"hola")
    cliente.falla = ErrorOCI(500, "X")
    assert c.post("/api/fuentes?nombre=b.md", content=b"hola").status_code == 503
    assert [f["nombre"] for f in c.get("/api/fuentes").json()["fuentes"]] == ["a.md"]
    nube._al_dia["local"] = 0.0  # toca volver a mirar y sigue caída: vale la copia del disco
    assert [f["nombre"] for f in c.get("/api/fuentes").json()["fuentes"]] == ["a.md"]


def test_a_los_veinte_dias_se_borra_de_los_dos_lados(nube_falsa, monkeypatch):
    cliente, almacen = nube_falsa
    almacen.guardar("subidas/ana/fotos/a.png", _png())
    almacen.guardar("runs/r1/run.json", b"{}")
    carpeta = nube.carpeta_de("ana")
    mini = carpeta / "fotos" / ".miniaturas" / "160" / "a.png.jpg"
    mini.parent.mkdir(parents=True)
    mini.write_bytes(b"x")
    monkeypatch.setattr(config, "SUBIDAS_DIAS", 20)
    assert nube.vence(HOY.timestamp()) == "2027-01-10T00:00:00+00:00"
    assert nube.vencer_subidas(HOY + timedelta(days=19, hours=23)) == 0 and (carpeta / "fotos" / "a.png").is_file()
    assert nube.vencer_subidas(HOY + timedelta(days=20)) == 1
    assert list(cliente.objetos) == ["fidalia/runs/r1/run.json"]
    assert not (carpeta / "fotos" / "a.png").exists() and not mini.exists()
    monkeypatch.setattr(config, "ALMACEN", "local")
    assert nube.vencer_subidas(HOY + timedelta(days=99)) == 0 and nube.vence(0) is None


def test_se_pone_al_dia_y_no_toca_lo_recien_escrito(nube_falsa):
    cliente, almacen = nube_falsa
    almacen.guardar("subidas/ana/fuentes/vieja.md", b"v1")
    carpeta = nube.carpeta_de("ana")
    (carpeta / "subiendo.md").write_bytes(b"x")
    cliente.objetos.clear()
    almacen.guardar("subidas/ana/fuentes/nueva.md", b"v2")
    assert (nube.carpeta_de("ana") / "vieja.md").is_file()  # dentro de los 10 minutos no gasta otro pedido
    nube._al_dia["ana"] = 0.0
    nube.carpeta_de("ana")
    assert sorted(p.name for p in carpeta.iterdir()) == ["nueva.md", "subiendo.md"]


def test_la_copia_sin_uso_se_borra_solo_del_disco(nube_falsa):
    cliente, almacen = nube_falsa
    almacen.guardar("subidas/ana/fuentes/a.md", b"hola")
    carpeta = nube.carpeta_de("ana")
    assert nube.limpiar_subidas() == 0
    viejo = time.time() - (config.VIDEOS_TEMP_HORAS + 1) * 3600
    os.utime(carpeta, (viejo, viejo))
    assert nube.limpiar_subidas() == 1 and not carpeta.exists() and len(cliente.objetos) == 1
    assert (nube.carpeta_de("ana") / "a.md").read_bytes() == b"hola"


def test_eliminar_la_cuenta_borra_lo_suyo_y_nada_mas(nube_falsa, monkeypatch):
    cliente, almacen = nube_falsa
    monkeypatch.setattr(config, "CUENTAS", True)
    c = TestClient(app)
    c.post("/api/sesion/registro", json={"email": "ana@ejemplo.com", "nombre": "Ana", "clave": "clave de prueba 1"})
    ana = Cuentas(almacen).invitado("ana@ejemplo.com")
    assert c.post("/api/fuentes?nombre=a.md", content=b"hola").status_code == 201
    almacen.guardar("subidas/local/fuentes/de-otro.md", b"x")
    assert carpeta_fuentes_de(ana.id).name == ana.id
    assert c.request("DELETE", "/api/cuenta", json={"confirmar": "ana@ejemplo.com"}).status_code == 200
    assert [n for n in cliente.objetos if "/subidas/" in n] == ["fidalia/subidas/local/fuentes/de-otro.md"]
    assert not (config.SUBIDAS_TEMP_DIR / ana.id).exists()


def test_claves_del_disco_para_copiar(nube_falsa, tmp_path):
    raiz = tmp_path / "fuentes"
    for r in ("a.pdf", "fotos/b c.png", "fotos/.miniaturas/160/b.jpg", "usuarios/u1/d.md", "usuarios/u1/fotos/e.png"):
        (raiz / r).parent.mkdir(parents=True, exist_ok=True)
        (raiz / r).write_bytes(b"x")
    claves = nube.archivos_del_disco()
    assert set(claves) == {"subidas/local/fuentes/a.pdf", "subidas/local/fotos/b c.png", "subidas/u1/fuentes/d.md",
                           "subidas/u1/fotos/e.png"}
    _, almacen = nube_falsa
    ruta = claves["subidas/local/fotos/b c.png"]
    assert copiar_a_oci.copiar_uno(AlmacenLocal(ruta.parent), almacen, ruta.name, "subidas/local/fotos/") == "copiado"


@pytest.mark.parametrize("mala", ["../x", "a/../b", "a..b", ".oculto", " x", "a/", "x ", "a\\b", "a\nb"])
def test_ninguna_clave_sale_de_su_lugar(mala):
    with pytest.raises(ValueError):
        modulo.validar_clave(mala)


def test_publicar_fuera_de_la_copia_temporal_no_hace_nada(tmp_path):
    nube.publicar(tmp_path / "x.md")
    nube.quitar(tmp_path / "x.md")
