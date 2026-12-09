"""SD3b · Cupo por usuario: ventana móvil de 24 h, exentos, devolución y 429 claro en POST /api/runs."""
import pytest

from app import config
from app.almacen.local import AlmacenLocal
from app.cuentas.cupo import VENTANA_SEG, CupoAgotado, Cupos


class Reloj:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


def test_ventana_movil_de_24_horas(tmp_path):
    reloj = Reloj()
    cupos = Cupos(AlmacenLocal(tmp_path), cupo=2, reloj=reloj)
    primero = cupos.reservar("u_ana")
    reloj.t += 3600
    cupos.reservar("u_ana")
    with pytest.raises(CupoAgotado) as info:
        cupos.reservar("u_ana")
    assert info.value.libera == primero + VENTANA_SEG
    assert cupos.uso("u_ana").publico() == {"usados": 2, "cupo": 2, "libera": primero + VENTANA_SEG}
    cupos.reservar("u_beto")  # el cupo es de cada uno
    reloj.t = primero + VENTANA_SEG + 1  # el primero salió de la ventana
    cupos.reservar("u_ana")
    assert cupos.uso("u_ana").usados == 2


def test_exento_y_devolver(tmp_path):
    cupos = Cupos(AlmacenLocal(tmp_path), cupo=1)
    for _ in range(3):
        cupos.reservar("u_duena", exento=True)
    assert cupos.uso("u_duena", exento=True).cupo == 0
    momento = cupos.reservar("u_ana")
    cupos.devolver("u_ana", momento)
    cupos.reservar("u_ana")  # se devolvió: vuelve a tener uno


def test_post_runs_con_cupo_agotado_da_429_y_un_422_no_gasta(monkeypatch, tmp_path):
    from fastapi.testclient import TestClient

    from app.api.sesion import obtener_cuentas
    from app.main import app
    from app.runs.registro import obtener_registro_runs
    from tests.test_rutas import hacer_entrada

    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUPO_DIARIO", 1)
    cuentas = obtener_cuentas()
    ana = cuentas.crear_usuario("ana@ejemplo.com", "Ana", "clave de prueba 1")
    cliente = TestClient(app)
    cliente.cookies.set(config.SESION_COOKIE, cuentas.abrir_sesion(ana))
    with cliente:
        assert cliente.post("/api/runs", json={}).status_code == 422  # inválido: no gasta cupo
        assert cliente.post("/api/runs", json=hacer_entrada()).status_code == 201
        r = cliente.post("/api/runs", json=hacer_entrada())
        assert r.status_code == 429 and "Usaste tu carrusel de las últimas 24 horas" in r.json()["motivos"][0]
        assert "se libera a las" in r.json()["motivos"][0] and int(r.headers["retry-after"]) > 0
        assert cliente.get("/api/cuenta").json()["cobro"]["uso"]["usados"] == 1
    obtener_registro_runs.cache_clear()
