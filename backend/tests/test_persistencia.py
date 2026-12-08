"""P2a · Los runs sobreviven a un reinicio: se guardan en el almacén y se recuperan de solo lectura."""
import asyncio

import pytest

from app.almacen import validar_clave
from app.almacen.local import AlmacenLocal
from app.runs import persistencia
from app.runs.registro import EstadoRun, RegistroRuns

ENTRADA = {"idioma_salida": "es"}


def _png():
    return b"\x89PNG\r\n\x1a\n" + b"0" * 20


async def _armar_run(registro, terminar=True):
    ejecucion = registro.crear(ENTRADA, None, "real")
    await ejecucion.emitir("orquestador", "run_iniciada", {"entrada": {}, "fuente": {}})
    ejecucion.guardar_imagen("foto-1", _png(), "image/png")
    if terminar:
        await ejecucion.cerrar()
    else:
        ejecucion.abrir_decision()
    await asyncio.gather(*list(registro._guardados))
    return ejecucion


def test_el_almacen_local_guarda_lee_y_lista_sin_salirse_de_su_carpeta(tmp_path):
    almacen = AlmacenLocal(tmp_path)
    almacen.guardar("runs/run_1/run.json", b"{}")
    assert almacen.leer("runs/run_1/run.json") == b"{}"
    assert almacen.leer("runs/run_2/run.json") is None
    assert almacen.listar("runs/") == ["runs/run_1/run.json"]
    for mala in ("../x", "runs/../x", "/abs", "runs//x", "a\b"):
        with pytest.raises(ValueError):
            validar_clave(mala)


def test_un_run_terminado_vuelve_igual_despues_de_reiniciar(tmp_path, monkeypatch):
    # El evento de prueba no cumple el contrato completo: aquí solo importa guardar y recuperar.
    monkeypatch.setattr("app.runs.registro.comprobar_evento", lambda e: [])
    almacen = AlmacenLocal(tmp_path)

    async def escenario():
        original = await _armar_run(RegistroRuns(3, 20, almacen))
        reiniciado = RegistroRuns(3, 20, almacen)  # memoria vacía, mismo almacén
        recuperado = await reiniciado.obtener_o_cargar(original.run_id)
        return original, recuperado, reiniciado

    original, recuperado, reiniciado = asyncio.run(escenario())
    assert recuperado.estado == EstadoRun.TERMINADA
    assert recuperado.eventos == original.eventos
    assert recuperado.obtener_imagen("foto-1") == (_png(), "image/png")
    assert reiniciado.obtener(original.run_id) is recuperado  # queda en memoria


def test_un_run_que_esperaba_la_aprobacion_vuelve_como_interrumpido(tmp_path, monkeypatch):
    monkeypatch.setattr("app.runs.registro.comprobar_evento", lambda e: [])
    almacen = AlmacenLocal(tmp_path)

    async def escenario():
        original = await _armar_run(RegistroRuns(3, 20, almacen), terminar=False)
        return await RegistroRuns(3, 20, almacen).obtener_o_cargar(original.run_id)

    recuperado = asyncio.run(escenario())
    assert recuperado.estado == EstadoRun.FALLIDA
    assert recuperado.fallo["datos"]["motivos"] == [persistencia.MOTIVO_INTERRUMPIDO]
    assert not recuperado.esperando_decision  # de solo lectura


def test_un_run_que_no_existe_o_con_id_raro_es_none(tmp_path):
    registro = RegistroRuns(3, 20, AlmacenLocal(tmp_path))
    assert asyncio.run(registro.obtener_o_cargar("run_no_existe")) is None
    assert asyncio.run(registro.obtener_o_cargar("../secreto")) is None


def test_sin_almacen_todo_sigue_en_memoria_como_antes():
    registro = RegistroRuns(3, 20)
    assert asyncio.run(registro.obtener_o_cargar("run_x")) is None


def _resolucion():
    from app.resolution import Resolucion

    return Resolucion(ficha={"slides": []}, plantilla_id="plantilla_prueba", modo_plantilla="fijo", num_slides=6)


async def _run_esperando(registro):
    """Un run que pidió la aprobación y quedó esperando (como al reiniciar el servidor en ese momento)."""
    ejecucion = registro.crear(ENTRADA, _resolucion(), "real")
    await ejecucion.emitir("orquestador", "run_iniciada", {"entrada": {}, "fuente": {}})
    ejecucion.abrir_decision()
    await ejecucion.emitir("sistema", "aprobacion_solicitada",
                           {"estado_revision": "aprobada", "hallazgos_abiertos": 0, "sello": {"x": 1}})
    ejecucion.avisar_cambio()
    await asyncio.gather(*list(registro._guardados))
    return ejecucion


def test_un_run_que_esperaba_la_aprobacion_se_reanuda_y_acepta_la_decision(tmp_path, monkeypatch):
    from app.runs.aprobacion import Decision, Rechazo
    from app.runs.orquestador_real import reanudar_aprobacion

    monkeypatch.setattr("app.runs.registro.comprobar_evento", lambda e: [])

    async def escenario():
        original = await _run_esperando(RegistroRuns(3, 20, AlmacenLocal(tmp_path)))
        reiniciado = RegistroRuns(3, 20, AlmacenLocal(tmp_path))
        reiniciado.al_reanudar = reanudar_aprobacion
        recuperado = await reiniciado.obtener_o_cargar(original.run_id)
        estado_al_volver = (recuperado.estado, recuperado.reanudada, recuperado.esperando_decision)
        assert recuperado.registrar_decision(Decision(rechazo=Rechazo("No sirve el gancho")))  # enseguida, sin 409
        await asyncio.gather(*list(reiniciado._tareas))
        return recuperado, estado_al_volver

    recuperado, estado_al_volver = asyncio.run(escenario())
    assert estado_al_volver == (EstadoRun.EN_CURSO, True, True)
    assert [e["tipo"] for e in recuperado.eventos][-2:] == ["rechazada", "run_finalizada"]
    assert recuperado.eventos[-1]["payload"]["estado_final"] == "rechazada"
    assert recuperado.estado == EstadoRun.TERMINADA


def test_sin_resolucion_guardada_o_sin_quien_reanude_vuelve_como_interrumpido(tmp_path, monkeypatch):
    from app.runs.orquestador_real import reanudar_aprobacion

    monkeypatch.setattr("app.runs.registro.comprobar_evento", lambda e: [])

    async def escenario():
        original = await _run_esperando(RegistroRuns(3, 20, AlmacenLocal(tmp_path)))
        sin_hook = await RegistroRuns(3, 20, AlmacenLocal(tmp_path)).obtener_o_cargar(original.run_id)
        # Un run.json de antes de este cambio: sin la resolución no se arriesga una decisión.
        clave = persistencia.clave_run(original.run_id)
        import json
        datos = json.loads(AlmacenLocal(tmp_path).leer(clave))
        datos.pop("resolucion")
        AlmacenLocal(tmp_path).guardar(clave, json.dumps(datos).encode())
        reiniciado = RegistroRuns(3, 20, AlmacenLocal(tmp_path))
        reiniciado.al_reanudar = reanudar_aprobacion
        viejo = await reiniciado.obtener_o_cargar(original.run_id)
        return sin_hook, viejo

    for recuperado in asyncio.run(escenario()):
        assert recuperado.estado == EstadoRun.FALLIDA and not recuperado.reanudada
