"""SD1c-1 · Cada uno ve solo sus runs: 404 si es de otro (como si no existiera); los de antes, del dueño legado."""
import pytest
from fastapi.testclient import TestClient

from app import config
from app.almacen.local import AlmacenLocal
from app.cuentas import Cuentas
from app.main import app
from app.runs import persistencia
from app.runs.registro import RegistroRuns, obtener_registro_runs


@pytest.fixture
def entorno(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "frank@ejemplo.com")
    almacen = AlmacenLocal(config.ALMACEN_DIR)
    cuentas = Cuentas(almacen)
    usuarios = {n: cuentas.crear_usuario(f"{n}@ejemplo.com", n, "clave de prueba 1") for n in ("ana", "beto", "frank")}
    registro = RegistroRuns(5, 50, almacen)
    app.dependency_overrides[obtener_registro_runs] = lambda: registro

    def cliente_de(nombre):
        c = TestClient(app)
        assert c.post("/api/sesion", json={"email": f"{nombre}@ejemplo.com", "clave": "clave de prueba 1"}).status_code == 200
        return c

    yield registro, usuarios, cliente_de, almacen
    app.dependency_overrides.pop(obtener_registro_runs, None)


def test_el_run_de_otro_da_404_en_todas_sus_rutas(entorno):
    registro, usuarios, cliente_de, _ = entorno
    run = registro.crear({}, None, "grabado", dueno=usuarios["ana"].id)
    ana, beto = cliente_de("ana"), cliente_de("beto")
    assert ana.get(f"/api/runs/{run.run_id}/informe").status_code == 200
    for metodo, ruta in [("get", "informe"), ("get", "exportar"), ("get", "imagenes/foto-1"), ("get", "eventos"),
                         ("post", "aprobacion"), ("post", "reverificar"), ("post", "asesor"), ("post", "critico_visual")]:
        r = getattr(beto, metodo)(f"/api/runs/{run.run_id}/{ruta}", **({"json": {}} if metodo == "post" else {}))
        assert r.status_code == 404, (ruta, r.status_code)


def test_el_dueno_se_guarda_y_sigue_valiendo_tras_un_reinicio(entorno):
    registro, usuarios, cliente_de, almacen = entorno
    run = registro.crear({}, None, "grabado", dueno=usuarios["ana"].id)
    run_json, nuevas = run.foto_para_guardar()
    persistencia.guardar(almacen, run.run_id, run_json, nuevas)
    nuevo = RegistroRuns(5, 50, almacen)  # el servidor se reinició: el run se recupera del almacén
    app.dependency_overrides[obtener_registro_runs] = lambda: nuevo
    assert cliente_de("ana").get(f"/api/runs/{run.run_id}/informe").status_code == 200
    assert cliente_de("beto").get(f"/api/runs/{run.run_id}/informe").status_code == 404


def test_un_run_de_antes_de_las_cuentas_es_del_dueno_legado(entorno):
    registro, _, cliente_de, _ = entorno
    viejo = registro.crear({}, None, "grabado")  # sin dueño: «local»
    assert cliente_de("frank").get(f"/api/runs/{viejo.run_id}/informe").status_code == 200
    assert cliente_de("ana").get(f"/api/runs/{viejo.run_id}/informe").status_code == 404


def test_sin_cuentas_todo_sigue_visible(monkeypatch):
    registro = RegistroRuns(5, 50)
    app.dependency_overrides[obtener_registro_runs] = lambda: registro
    try:
        run = registro.crear({}, None, "grabado", dueno="u_otro")
        assert TestClient(app).get(f"/api/runs/{run.run_id}/informe").status_code == 200
    finally:
        app.dependency_overrides.pop(obtener_registro_runs, None)
