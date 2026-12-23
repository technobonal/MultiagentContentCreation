"""Un run reanudado tras un reinicio vuelve a tener «Que lo corrija el agente» (si la fuente es la misma)."""
import asyncio
from types import SimpleNamespace

from app.agentes.estratega import Brief
from app.almacen.local import AlmacenLocal
from app.fuentes.cargador_fuente import FuenteError
from app.runs import orquestador_real
from app.runs.orquestador_real import reanudar_aprobacion, restaurar_reverificacion
from app.runs.reanudacion import brief_desde, material_de, textos_del_redactor
from app.runs.registro import RegistroRuns
from app.runs.reverificacion import Reverificacion
from tests.test_persistencia import _run_esperando

HUELLA = "a" * 64


def test_el_plan_del_estratega_se_guarda_y_se_rearma_igual():
    brief = Brief("Ángulo", "Tono", {1: (0, 2), 3: (5,)}, modelo="m", fallback=False)
    rearmado = brief_desde(material_de(brief))
    assert (rearmado.angulo, rearmado.tono, rearmado.fragmentos_por_slide) == ("Ángulo", "Tono", {1: (0, 2), 3: (5,)})
    assert brief_desde(None) is None
    assert brief_desde({"angulo": "a"}) is None


def test_los_textos_vigentes_son_la_ultima_propuesta_con_la_edicion_encima():
    eventos = [
        {"tipo": "texto_propuesto", "slide": 1, "payload": {"campo": "titulo", "texto": "Viejo"}},
        {"tipo": "texto_propuesto", "slide": 1, "payload": {"campo": "cuerpo", "texto": "Cuerpo"}},
        {"tipo": "texto_propuesto", "slide": 1, "payload": {"campo": "titulo", "texto": "Corregido"}},
        {"tipo": "editada", "slide": 1, "payload": {"campo": "cuerpo", "texto_antes": "Cuerpo", "texto_despues": "Mío"}},
    ]
    assert textos_del_redactor(eventos)[1].campos == {"titulo": "Corregido", "cuerpo": "Mío"}


def _ejecucion(material=True):
    eventos = [{"tipo": "fuente_indexada", "payload": {"sha256": HUELLA}}]
    return SimpleNamespace(
        run_id="run_x", dueno="local", entrada={"fuente": {"referencia": "salud.pdf"}},
        resolucion=SimpleNamespace(ficha={"slides": []}), eventos=eventos, material_asesor={},
        material={"angulo": "a", "tono": "t", "fragmentos_por_slide": {"1": [0]}} if material else None,
    )


def _fuente(huella=HUELLA):
    return SimpleNamespace(sha256=huella, fragmentos=[SimpleNamespace(texto="La salud es un derecho.")])


def _restaurar(ejecucion, cargar):
    return asyncio.run(restaurar_reverificacion(ejecucion, cliente=None, kit={}, cargar=cargar))


def test_con_la_misma_fuente_se_rearma_y_el_asesor_recupera_sus_fragmentos():
    ejecucion = _ejecucion()
    assert callable(_restaurar(ejecucion, lambda ref, carpeta: _fuente()))
    assert ejecucion.material_asesor == {1: ("La salud es un derecho.",)}


def test_sin_plan_con_otra_fuente_o_sin_fuente_no_se_rearma():
    assert _restaurar(_ejecucion(material=False), lambda ref, carpeta: _fuente()) is None
    assert _restaurar(_ejecucion(), lambda ref, carpeta: _fuente("b" * 64)) is None  # cambió: las citas no valen

    def sin_archivo(ref, carpeta):
        raise FuenteError("fuente_inexistente", "No está.")

    assert _restaurar(_ejecucion(), sin_archivo) is None


def test_un_run_reanudado_con_contexto_vuelve_a_aceptar_al_agente(tmp_path, monkeypatch):
    monkeypatch.setattr("app.runs.registro.comprobar_evento", lambda e: [])
    pedidos = []

    async def reverificar(pedido):
        pedidos.append(pedido)

    async def restaurar(ejecucion, cliente, kit, agentes=None):
        return reverificar

    monkeypatch.setattr(orquestador_real, "restaurar_reverificacion", restaurar)
    contexto = SimpleNamespace(cliente=None, kit_para_run=lambda: {})

    async def escenario():
        original = await _run_esperando(RegistroRuns(3, 20, AlmacenLocal(tmp_path)))
        reiniciado = RegistroRuns(3, 20, AlmacenLocal(tmp_path))
        reiniciado.al_reanudar = lambda e: reanudar_aprobacion(e, contexto=contexto)
        recuperado = await reiniciado.obtener_o_cargar(original.run_id)
        for _ in range(20):  # el rearmado corre en la tarea de reanudación
            await asyncio.sleep(0)
        assert recuperado.reanudada is False
        assert recuperado.registrar_reverificacion(Reverificacion(slide=1, modo="agente", ediciones=()))
        for _ in range(20):
            await asyncio.sleep(0)
        return recuperado

    recuperado = asyncio.run(escenario())
    assert [p.slide for p in pedidos] == [1]
    assert recuperado.rondas_reverif == 1


def test_sin_contexto_queda_como_antes_solo_decidir(tmp_path, monkeypatch):
    monkeypatch.setattr("app.runs.registro.comprobar_evento", lambda e: [])

    async def escenario():
        original = await _run_esperando(RegistroRuns(3, 20, AlmacenLocal(tmp_path)))
        reiniciado = RegistroRuns(3, 20, AlmacenLocal(tmp_path))
        reiniciado.al_reanudar = reanudar_aprobacion
        recuperado = await reiniciado.obtener_o_cargar(original.run_id)
        await asyncio.sleep(0)
        return recuperado

    assert asyncio.run(escenario()).reanudada is True
