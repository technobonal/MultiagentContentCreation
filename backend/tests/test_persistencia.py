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
