"""SD2 · Eliminar la cuenta borra todo lo de esa persona y nada de los demás, con la nube y con el disco."""
import asyncio
import json

import pytest
from fastapi.testclient import TestClient
from test_almacen_oci import ErrorOCI, _nuevo

from app import almacen as modulo
from app import config
from app.agentes import lecciones
from app.almacen import crear_almacen, inventario
from app.api.sesion import obtener_cuentas
from app.cuentas.borrado import borrar_rastro
from app.main import app
from app.runs import bitacora, persistencia
from app.runs.metricas import guardar_metricas, leer_metricas
from app.runs.rechazos import leer_rechazos
from app.runs.registro import EstadoRun, RegistroRuns, obtener_registro_runs
from app.video.archivo import publicar_mp4

CLAVE = "clave de prueba 1"


@pytest.fixture(params=["local", "oci"])
def plataforma(request, monkeypatch, tmp_path):
    cliente, almacen = _nuevo()
    monkeypatch.setattr(modulo, "almacen_oci", lambda: almacen)
    monkeypatch.setattr(config, "ALMACEN", request.param)
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "SUBIDAS_DIAS", 0)
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path / "fuentes")
    monkeypatch.setattr(config, "VIDEOS_DIR", tmp_path / "videos")
    monkeypatch.setattr(inventario, "_duenos", {})
    monkeypatch.setattr(bitacora, "_memoria", {})
    registro = RegistroRuns(2, 10, crear_almacen())
    app.dependency_overrides[obtener_registro_runs] = lambda: registro
    yield cliente, registro
    app.dependency_overrides.pop(obtener_registro_runs)
    persistencia.OLVIDADOS.clear()


def _persona(nombre):
    c = TestClient(app, raise_server_exceptions=False)
    r = c.post("/api/sesion/registro", json={"email": f"{nombre}@ejemplo.com", "nombre": nombre, "clave": CLAVE})
    return c, r.json()["usuario"]["id"]


def _llenar(dueno, sufijo):
    a = crear_almacen()
    con, sin = f"run_{sufijo}1", f"run_{sufijo}2"  # uno con métricas y otro que no llegó a tenerlas
    for run in (con, sin):
        a.guardar(f"runs/{run}/run.json", json.dumps({"dueno": dueno}).encode())
        a.guardar(f"runs/{run}/imagenes/f1", b"x")
        a.guardar(f"videos/{run}/v.mp4", b"x")
    guardar_metricas(config.METRICAS_ARCHIVO, {"run_id": con, "fecha": "2026-12-21T10:00:00+00:00", "dueno": dueno})
    bitacora.agregar(config.RECHAZOS_ARCHIVO, {"run_id": con, "fecha": "2026-12-21T10:00:00+00:00", "dueno": dueno})
    lecciones.guardar(config.LECCIONES_ARCHIVO, [*lecciones.cargar(config.LECCIONES_ARCHIVO),
                                                 lecciones.Leccion("redactor", f"regla de {sufijo}", con, "x", dueno=dueno)])
    a.guardar(f"cuentas/uso/{dueno}.json", b'{"runs": []}')
    (config.VIDEOS_TEMP_DIR / con).mkdir(parents=True, exist_ok=True)
    (config.VIDEOS_TEMP_DIR / con / "v.mp4").write_bytes(b"x")


def _eliminar(c, nombre):
    return c.request("DELETE", "/api/cuenta", json={"confirmar": f"{nombre}@ejemplo.com"})


def _comprobar(ana, beto):
    claves = crear_almacen().listar("")
    assert not [c for c in claves if "run_a" in c or ana in c]
    for c in ("runs/run_b1/run.json", "runs/run_b2/imagenes/f1", "videos/run_b2/v.mp4", "runs/run_l1/run.json",
              f"cuentas/uso/{beto}.json"):
        assert c in claves
    assert {m["dueno"] for m in leer_metricas(config.METRICAS_ARCHIVO)} == {beto, "local"}
    assert {m["dueno"] for m in leer_rechazos(config.RECHAZOS_ARCHIVO)} == {beto, "local"}
    assert [x.texto for x in lecciones.cargar(config.LECCIONES_ARCHIVO)] == ["regla de b", "regla de l"]
    assert not (config.VIDEOS_TEMP_DIR / "run_a1").exists() and (config.VIDEOS_TEMP_DIR / "run_b1").exists()


def test_borra_todo_lo_suyo_y_nada_de_los_demas(plataforma):
    (c, ana), (_, beto) = _persona("ana"), _persona("beto")
    for dueno, sufijo in ((ana, "a"), (beto, "b"), ("local", "l")):
        _llenar(dueno, sufijo)
    assert c.post("/api/fuentes?nombre=a.md", content=b"hola").status_code == 201
    assert _eliminar(c, "ana").status_code == 200
    _comprobar(ana, beto)
    assert obtener_cuentas().buscar(ana) is None and obtener_cuentas().buscar(beto) is not None


@pytest.mark.parametrize("plataforma", ["oci"], indirect=True)
@pytest.mark.parametrize("cuantos", range(9))
def test_si_la_nube_se_corta_en_cualquier_punto_se_puede_repetir(plataforma, monkeypatch, cuantos):
    cliente, _ = plataforma
    (c, ana), (_, beto) = _persona("ana"), _persona("beto")
    for dueno, sufijo in ((ana, "a"), (beto, "b"), ("local", "l")):
        _llenar(dueno, sufijo)
    original, hechos = cliente.delete_object, []

    def corta(*args):
        if len(hechos) >= cuantos:
            raise ErrorOCI(500, "X")
        hechos.append(1)
        return original(*args)

    monkeypatch.setattr(cliente, "delete_object", corta)
    assert _eliminar(c, "ana").status_code == 503
    assert obtener_cuentas().buscar(ana) is not None
    monkeypatch.setattr(cliente, "delete_object", original)
    monkeypatch.setattr(inventario, "_duenos", {})  # como si el servidor se hubiera reiniciado
    monkeypatch.setattr(bitacora, "_memoria", {})
    assert _eliminar(c, "ana").status_code == 200
    _comprobar(ana, beto)


def test_la_cuenta_del_administrador_no_se_elimina(plataforma, monkeypatch):
    monkeypatch.setattr(config, "ADMIN_EMAILS", {"ana@ejemplo.com"})
    cuentas = obtener_cuentas()
    ana = cuentas.crear_usuario("ana@ejemplo.com", "Ana", CLAVE)
    c = TestClient(app)
    c.post("/api/sesion", json={"email": "ana@ejemplo.com", "clave": CLAVE})
    assert _eliminar(c, "ana").status_code == 409 and cuentas.buscar(ana.id) is not None


def test_lo_que_no_tiene_cuenta_nunca_se_borra(plataforma):
    for quien in ("local", ""):
        with pytest.raises(ValueError):
            borrar_rastro(quien, set())


@pytest.mark.parametrize("plataforma", ["local"], indirect=True)
def test_corta_lo_que_esta_corriendo_y_no_se_vuelve_a_guardar(plataforma, tmp_path):
    _, registro = plataforma
    registro.max_activos = 1

    async def probar():
        cortadas, arranco = [], asyncio.Event()

        async def trabajo(e):
            arranco.set()
            try:
                await asyncio.sleep(60)
            except asyncio.CancelledError:
                cortadas.append(e.run_id)
                e.avisar_cambio()
                raise

        suya, en_fila, ajena = (registro.crear({}, None, "real", d) for d in ("ana", "ana2", "beto"))
        en_fila.dueno = "ana"
        for e in (suya, en_fila, ajena):
            registro.encolar(e, trabajo(e))
        await arranco.wait()
        ids = await registro.olvidar("ana")
        assert ids == {suya.run_id, en_fila.run_id} and cortadas == [suya.run_id]
        assert suya.estado == EstadoRun.FALLIDA and registro.en_memoria() == [ajena]
        await asyncio.sleep(0)
        assert registro.posicion(ajena.run_id) == 0  # el turno pasó al siguiente
        persistencia.guardar(crear_almacen(), suya.run_id, b"{}", {})
        mp4 = tmp_path / suya.run_id / "v.mp4"
        mp4.parent.mkdir()
        parcial = mp4.with_suffix(".parcial.mp4")
        parcial.write_bytes(b"x")
        await publicar_mp4(parcial, mp4, [])
        assert crear_almacen().listar("") == [] and not mp4.exists() and not parcial.exists()
        await registro.cancelar_todo()

    asyncio.run(probar())
