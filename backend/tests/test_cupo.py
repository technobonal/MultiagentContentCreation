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


def test_run_fallido_por_el_sistema_devuelve_el_cupo_una_sola_vez():
    import asyncio

    from app.runs.registro import Ejecucion

    async def correr():
        llamadas = []
        fallido = Ejecucion("run_f", {}, None, "real")
        fallido.al_fallar = lambda: llamadas.append(1)
        await fallido.fallar("se cayó Groq")
        await fallido.fallar("otra vez")  # ya estaba cerrado: no devuelve dos veces
        bien = Ejecucion("run_b", {}, None, "real")
        bien.al_fallar = lambda: llamadas.append(2)
        await bien.cerrar()  # terminó bien: el carrusel cuenta
        roto = Ejecucion("run_r", {}, None, "real")
        roto.al_fallar = lambda: 1 / 0
        await roto.fallar("x")  # si devolver falla, el run igual queda fallido
        return llamadas, roto.estado.value

    assert asyncio.run(correr()) == ([1], "fallida")


def test_post_runs_deja_listo_devolver_el_cupo_si_el_run_falla(monkeypatch):
    from fastapi.testclient import TestClient

    from app.api.sesion import obtener_cuentas
    from app.main import app
    from app.runs.registro import obtener_registro_runs
    from tests.test_rutas import hacer_entrada

    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUPO_DIARIO", 1)
    cuentas = obtener_cuentas()
    beto = cuentas.crear_usuario("beto@ejemplo.com", "Beto", "clave de prueba 1")
    cliente = TestClient(app)
    cliente.cookies.set(config.SESION_COOKIE, cuentas.abrir_sesion(beto))
    with cliente:
        run_id = cliente.post("/api/runs", json=hacer_entrada()).json()["run_id"]
        assert cliente.get("/api/cuenta").json()["cobro"]["uso"]["usados"] == 1
        obtener_registro_runs().obtener(run_id).al_fallar()  # lo que hace `terminar` si el run falla
        assert cliente.get("/api/cuenta").json()["cobro"]["uso"]["usados"] == 0
    obtener_registro_runs.cache_clear()
