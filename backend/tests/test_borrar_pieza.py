"""UF3 · Cancelar o borrar una pieza y volver a pedirla igual: borra solo esa, solo si es de quien pide."""
import asyncio

from test_eliminar_cuenta import _llenar, _persona, plataforma  # noqa: F401

from app import config
from app.almacen import crear_almacen
from app.runs import persistencia, portada
from app.runs.metricas import leer_metricas
from app.runs.rechazos import leer_rechazos
from app.runs.registro import EstadoRun, RegistroRuns


def test_borra_la_pieza_con_todo_lo_suyo_y_deja_las_demas(plataforma):  # noqa: F811
    ana, id_ana = _persona("ana")
    _llenar(id_ana, "aaa")
    assert ana.request("DELETE", "/api/runs/run_aaa1").json() == {"borrada": "run_aaa1", "cupo_devuelto": False}
    claves = crear_almacen().listar("")
    assert not [c for c in claves if "run_aaa1" in c and not c.startswith("aprendizaje/rechazos")]
    assert {"runs/run_aaa2/run.json", "videos/run_aaa2/v.mp4"} <= set(claves)
    assert leer_metricas(config.METRICAS_ARCHIVO) == []
    assert len(leer_rechazos(config.RECHAZOS_ARCHIVO)) == 1  # el motivo del rechazo enseña: se conserva
    assert not (config.VIDEOS_TEMP_DIR / "run_aaa1").exists()
    assert ana.request("DELETE", "/api/runs/run_aaa1").status_code == 404


def test_la_de_otra_persona_no_se_borra_ni_se_lee(plataforma):  # noqa: F811
    _, id_ana = _persona("ana")
    beto, _ = _persona("beto")
    _llenar(id_ana, "aaa")
    for run in ("run_aaa1", "run_aaa2", "run_nada", "..%2Fcuentas"):
        assert beto.request("DELETE", f"/api/runs/{run}").status_code == 404
    assert beto.get("/api/runs/run_aaa2/pedido").status_code == 404
    assert "runs/run_aaa1/run.json" in crear_almacen().listar("runs/")
    assert not persistencia.OLVIDADOS


def test_el_pedido_vuelve_tal_como_se_mando(plataforma):  # noqa: F811
    ana, id_ana = _persona("ana")
    entrada = {"fuente": {"referencia": "guia.pdf"}, "destino": {"publicacion": "tips"}}
    crudo = persistencia.serializar("run_igual1", entrada, "real", "terminada", None, [], {}, dueno=id_ana)
    persistencia.guardar(crear_almacen(), "run_igual1", crudo, {})
    portada.olvidar("run_igual1")
    assert ana.get("/api/runs/run_igual1/pedido").json() == entrada


def test_cancelar_corta_el_trabajo_libera_el_turno_y_no_se_vuelve_a_guardar(tmp_path):
    from app.almacen.local import AlmacenLocal

    async def prueba():
        registro = RegistroRuns(1, 10, AlmacenLocal(tmp_path))
        arranco, devueltos = [], []

        async def trabajar(e):
            arranco.append(e.run_id)
            await asyncio.sleep(60)

        corre, espera, sigue = (registro.crear({}, None, "real") for _ in range(3))
        for e in (corre, espera, sigue):
            e.al_fallar = lambda rid=e.run_id: devueltos.append(rid)
            registro.encolar(e, trabajar(e))
        await asyncio.sleep(0)
        assert await registro.olvidar_pieza(espera.run_id) is True  # en la fila: no gastó nada
        assert await registro.olvidar_pieza(corre.run_id) is False  # ya trabajaba: cuenta
        await asyncio.sleep(0.01)
        assert devueltos == [espera.run_id]
        assert arranco == [corre.run_id, sigue.run_id]  # el turno pasó al siguiente
        assert (corre.estado, corre.fallo["datos"]["motivos"]) == (EstadoRun.FALLIDA, ["Cancelaste esta pieza."])
        assert [e.run_id for e in registro.en_memoria()] == [sigue.run_id]
        await registro.olvidar_pieza(sigue.run_id)
        assert not list(tmp_path.rglob("run.json"))

    try:
        asyncio.run(prueba())
    finally:
        persistencia.OLVIDADOS.clear()
