"""SD2 · «Almacenamiento OCI»: totales por tipo, por usuario y por día, y solo para el administrador."""
import json
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient
from test_almacen_oci import _nuevo

from app import config
from app.almacen import AlmacenError, inventario
from app.almacen.inventario import calcular, tipo_de
from app.api.sesion import obtener_cuentas
from app.cuentas import Cuentas
from app.main import app

HOY = datetime(2026, 12, 21, 15, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def _limpio(monkeypatch, tmp_path):
    monkeypatch.setattr(inventario, "_memoria", None)
    monkeypatch.setattr(inventario, "_duenos", {})
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path / "fuentes")
    monkeypatch.setattr(config, "VIDEOS_DIR", tmp_path / "videos")
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "frank@ejemplo.com")
    monkeypatch.setattr(config, "ADMIN_EMAILS", {"frank@ejemplo.com"})


def test_tipo_de_cada_clave():
    assert [tipo_de(c) for c in ("videos/r/a.mp4", "runs/r/imagenes/x", "runs/r/run.json", "cuentas/usuarios.json", "subidas/u/fotos/a.png",
                                 "subidas/u/fuentes/a.pdf",
                                 "aprendizaje/lecciones.json", "raro/x")] == [
        "videos", "fotos", "runs", "cuentas", "fotos", "fuentes", "aprendizaje", "otros"]


def test_suma_por_tipo_usuario_y_dia(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "ALMACEN", "oci")
    cliente, almacen = _nuevo()
    monkeypatch.setattr("app.runs.bitacora.crear_almacen", lambda: almacen)
    cuentas = Cuentas(almacen)
    cuentas.crear_usuario("frank@ejemplo.com", "Frank")
    ana = cuentas.crear_usuario("ana@ejemplo.com", "Ana")
    run_ana = json.dumps({"dueno": ana.id}).encode()
    almacen.guardar("runs/r1/run.json", run_ana)
    almacen.guardar("runs/r1/imagenes/f1", b"x" * 100)
    almacen.guardar("videos/r1/a.mp4", b"x" * 1000)
    almacen.guardar("videos/r1/a.avisos.json", b"[]")
    almacen.guardar("runs/r2/run.json", b"{}")  # anterior a las cuentas: del dueño legado
    almacen.guardar("runs/r3/run.json", b'{"dueno": "borrado"}')
    cliente.objetos["otro-proyecto/secreto.pdf"] = b"x" * 50
    almacen.guardar(f"subidas/{ana.id}/fuentes/guía (2).md", b"hola")
    almacen.guardar("subidas/local/fotos/a.png", b"x" * 10)  # del dueño legado

    d = calcular(almacen, HOY)
    tipos = {t["tipo"]: (t["bytes"], t["archivos"]) for t in d["tipos"]}
    assert tipos["videos"] == (1002, 2) and tipos["fotos"] == (110, 2) and tipos["fuentes"] == (4, 1) and tipos["runs"][1] == 3
    assert d["total"]["bytes"] == sum(b for b, _ in tipos.values()) and "otros" not in tipos
    assert d["otros_proyectos"] == {"bytes": 50, "archivos": 1} and "secreto" not in json.dumps(d)
    assert d["videos"] == {"cantidad": 1, "bytes_medio": 1000, "vencen_dias": config.VIDEOS_DIAS}
    assert d["pedidos"] is None
    consumo = {"otros_buckets": {"bytes": 7, "archivos": 2}, "pedidos": {"mes": 5}}
    con_consumo = calcular(almacen, HOY, consumo)
    assert con_consumo["otros_proyectos"] == {"bytes": 57, "archivos": 3} and con_consumo["pedidos"] == {"mes": 5}
    assert len(d["dias"]) == 30 and d["dias"][-1] == {"dia": "2026-12-21", **d["total"]}
    assert [(f["nombre"], f["bytes"]) for f in d["usuarios"]["filas"]] == [("Ana", 1106 + len(run_ana)), ("Frank", 12)]
    assert d["usuarios"]["total"] == 2 and d["usuarios"]["sin_cuenta_bytes"] == len(b'{"dueno": "borrado"}')


def test_con_la_nube_caida_falla_en_lugar_de_decir_cero():
    cliente, almacen = _nuevo()
    cliente.falla = OSError()
    with pytest.raises(AlmacenError):
        calcular(almacen, HOY)


def _cliente(usuario):
    c = TestClient(app)
    c.cookies.set(config.SESION_COOKIE, obtener_cuentas().abrir_sesion(usuario))
    return c


def test_solo_el_administrador_lo_ve():
    cuentas = obtener_cuentas()
    frank = _cliente(cuentas.crear_usuario("frank@ejemplo.com", "Frank"))
    ana = _cliente(cuentas.crear_usuario("ana@ejemplo.com", "Ana"))
    url = "/api/admin/almacenamiento"
    assert TestClient(app).get(url).status_code == 401 and ana.get(url).status_code == 403
    assert "admin" not in ana.get("/api/sesion").json()["usuario"]
    assert frank.get("/api/sesion").json()["usuario"]["admin"] is True
    r = frank.get(url)
    assert r.status_code == 200 and r.json()["usuarios"]["total"] == 2 and r.json()["lugar"] == "local"


def test_un_email_de_administrador_sin_verificar_no_alcanza():
    assert _cliente(obtener_cuentas().crear_usuario("frank@ejemplo.com", "Impostor", "clave larga 1", False)).get(
        "/api/admin/almacenamiento").status_code == 403


def test_recuerda_un_minuto_y_se_puede_refrescar(monkeypatch):
    vueltas = []
    monkeypatch.setattr(inventario, "calcular", lambda *_: vueltas.append(1) or {"n": len(vueltas)})
    assert inventario.medir() == inventario.medir() == {"n": 1} and inventario.medir(refrescar=True) == {"n": 2}
