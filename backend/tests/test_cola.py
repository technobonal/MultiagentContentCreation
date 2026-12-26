"""SD3a · Cola justa: turnos, fila FIFO, el turno se libera al pedir aprobación y un run por usuario con cuentas."""
import asyncio

import pytest

from app import config
from app.runs.registro import EstadoRun, LimiteDeRuns, RegistroRuns


APROBACION = {"estado_revision": "aprobada", "hallazgos_abiertos": 0,
              "sello": {"afirmaciones_respaldadas": 2, "afirmaciones_totales": 2}}


async def _generar(ejecucion, listo: asyncio.Event, pedir_aprobacion=False):
    """Un orquestador de juguete: espera la señal; luego pide aprobación (suelta el turno) o termina."""
    await listo.wait()
    if pedir_aprobacion:
        await ejecucion.emitir("sistema", "aprobacion_solicitada", APROBACION)
        await asyncio.sleep(30)  # espera a una persona, sin turno
    else:
        await ejecucion.cerrar()


def test_fila_fifo_y_el_turno_pasa_al_terminar():
    async def escenario():
        reg = RegistroRuns(max_activos=1, max_conservados=20)
        senales = [asyncio.Event() for _ in range(3)]
        runs = []
        for s in senales:
            e = reg.crear({}, None, "real")
            reg.encolar(e, _generar(e, s))
            runs.append(e)
        assert [reg.posicion(e.run_id) for e in runs] == [0, 1, 2]
        senales[0].set()
        await asyncio.sleep(0.05)
        assert [reg.posicion(e.run_id) for e in runs] == [None, 0, 1]
        for s in senales[1:]:
            s.set()
        await asyncio.sleep(0.05)
        assert all(e.estado == EstadoRun.TERMINADA for e in runs)

    asyncio.run(escenario())


def test_esperar_la_aprobacion_no_ocupa_un_turno():
    async def escenario():
        reg = RegistroRuns(max_activos=1, max_conservados=20)
        a, b = reg.crear({}, None, "real"), reg.crear({}, None, "real")
        sa, sb = asyncio.Event(), asyncio.Event()
        reg.encolar(a, _generar(a, sa, pedir_aprobacion=True))
        reg.encolar(b, _generar(b, sb))
        assert reg.posicion(b.run_id) == 1
        sa.set()
        await asyncio.sleep(0.05)
        assert a.estado == EstadoRun.EN_CURSO and reg.posicion(a.run_id) is None  # espera a una persona
        assert reg.posicion(b.run_id) == 0  # ya genera
        await reg.cancelar_todo()

    asyncio.run(escenario())


def test_con_cuentas_un_solo_carrusel_por_usuario_en_camino(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)

    async def escenario():
        reg = RegistroRuns(max_activos=2, max_conservados=20)
        a = reg.crear({}, None, "real", dueno="u_ana")
        sa = asyncio.Event()
        reg.encolar(a, _generar(a, sa, pedir_aprobacion=True))
        with pytest.raises(LimiteDeRuns, match="Ya tienes un carrusel"):
            reg.crear({}, None, "real", dueno="u_ana")
        reg.crear({}, None, "real", dueno="u_beto")  # otro usuario sí entra
        sa.set()
        await asyncio.sleep(0.05)
        reg.crear({}, None, "real", dueno="u_ana")  # ya pidió aprobación: puede empezar otro
        await reg.cancelar_todo()

    asyncio.run(escenario())


def test_un_run_cerrado_mientras_esperaba_no_gasta_turno():
    async def escenario():
        reg = RegistroRuns(max_activos=1, max_conservados=20)
        a, b, c = (reg.crear({}, None, "real") for _ in range(3))
        sa, sc = asyncio.Event(), asyncio.Event()
        reg.encolar(a, _generar(a, sa))
        reg.encolar(b, _generar(b, asyncio.Event()))
        reg.encolar(c, _generar(c, sc))
        await b.fallar("cancelado")  # se cerró en la fila
        sa.set()
        await asyncio.sleep(0.05)
        assert reg.posicion(c.run_id) == 0
        sc.set()
        await asyncio.sleep(0.05)
        assert c.estado == EstadoRun.TERMINADA

    asyncio.run(escenario())
