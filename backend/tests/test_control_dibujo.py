"""Control del slide terminado (2026-12-22): el lienzo mide el dibujo real y el semáforo pone en rojo lo que falla.

Sin red ni navegador: la ejecución se arma a mano y el cuerpo es lo que mandaría el lienzo.
"""

import pytest

from app.events.validador import comprobar_evento
from app.runs.control_dibujo import ControlInvalido, es_repetido, validar_control
from app.runs.semaforo import informe
from tests.test_rutas import ajustes, cliente_http, correr, falsos, hacer_entrada, kit_de_prueba, registro  # noqa: F401
from tests.test_rutas_aprobacion import _run_esperando

TAPADO = {"slide": 1, "campo": "titulo", "tipo": "texto_sobre_foto",
          "explicacion": "Las letras del título quedan debajo de la foto (30 px)."}


def _control(ej, problemas, slides=(1,)):
    async def llamada():
        async with cliente_http() as c:
            return await c.post(f"/api/runs/{ej.run_id}/control_dibujo", json={"slides": list(slides), "problemas": problemas})
    return correr(llamada())


def _fila(eventos, n=1):
    return next(f for f in informe(eventos)["slides"] if f["slide"] == n)


def test_un_problema_medido_pone_el_slide_en_rojo_y_el_evento_cumple_el_contrato(falsos, registro):
    ej = correr(_run_esperando(registro))
    r = _control(ej, [TAPADO])
    assert r.status_code == 200 and not r.json()["visto_bueno"]
    evento = ej.eventos[-1]
    assert (evento["tipo"], evento["agente"]) == ("control_dibujo", "sistema") and comprobar_evento(evento) == []
    assert any("texto sobre la foto" in m for m in _fila(ej.eventos)["motivos"])


def test_un_control_nuevo_sin_problemas_lo_vuelve_a_verde_y_uno_repetido_no_se_emite(falsos, registro):
    ej = correr(_run_esperando(registro))
    _control(ej, [TAPADO])
    _control(ej, [TAPADO])
    assert sum(e["tipo"] == "control_dibujo" for e in ej.eventos) == 1  # repintar no llena el run de eventos
    _control(ej, [])
    assert _fila(ej.eventos)["color"] == "verde"


def test_si_el_texto_cambia_despues_el_control_viejo_no_cuenta(falsos, registro):
    async def escenario():
        ej = await _run_esperando(registro)
        await ej.emitir("sistema", "control_dibujo", {"slides": [1], "problemas": [TAPADO]})
        await ej.emitir("director_arte", "escribir_texto", {"campo": "titulo", "texto": "Salud"}, slide=1)
        return ej
    ej = correr(escenario())
    assert not any("Dibujo" in m for m in _fila(ej.eventos)["motivos"])


@pytest.mark.parametrize("cuerpo, motivo", [
    ({"slides": [1], "problemas": [{**TAPADO, "tipo": "feo"}]}, ""),
    ({"slides": [5], "problemas": []}, "no tiene los slides"),
    ({"slides": [], "problemas": [TAPADO]}, "no se midieron"),
    ("nada", "objeto"),
])
def test_un_cuerpo_que_no_sirve_se_rechaza_antes_de_emitir(falsos, registro, cuerpo, motivo):
    ej = correr(_run_esperando(registro))
    with pytest.raises(ControlInvalido) as exc:
        validar_control(cuerpo, ej.eventos, ej.run_id)
    assert motivo in " ".join(exc.value.motivos)
    antes = len(ej.eventos)
    if isinstance(cuerpo, dict):
        async def llamada():
            async with cliente_http() as c:
                return await c.post(f"/api/runs/{ej.run_id}/control_dibujo", json=cuerpo)
        assert correr(llamada()).status_code == 422
    assert len(ej.eventos) == antes and ej.esperando_decision  # el run sigue vivo


def test_sin_esperar_decision_no_se_acepta(falsos, registro):
    ej = correr(_run_esperando(registro, esperando=False))
    assert _control(ej, [TAPADO]).status_code == 409


def test_repetido_compara_por_slide():
    eventos = [{"seq": 1, "tipo": "control_dibujo", "payload": {"slides": [1, 2], "problemas": [TAPADO]}}]
    assert es_repetido({"slides": [1], "problemas": [TAPADO]}, eventos)
    assert not es_repetido({"slides": [1], "problemas": []}, eventos)
    assert not es_repetido({"slides": [3], "problemas": []}, eventos)
