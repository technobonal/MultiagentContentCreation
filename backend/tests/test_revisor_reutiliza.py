"""CR4-1: el revisor no paga dos veces por la misma frase, y las copias literales de la fuente las aprueba el código."""

import asyncio
from types import SimpleNamespace

import pytest

import app.agentes.revisor_fidelidad as rf
from app.agentes.adaptadores_ciclo import EstadoCarrusel, RevisorCarrusel
from app.runs.orquestador_real import _Etapa, _Medidor
from tests.test_revisor_fidelidad import CITA_P0, FUENTE, PedirFalso, _a, _brief, _texto

A, B, C = "Duran un mes como máximo.", "El equipo es pequeño.", "El equipo es enorme."


@pytest.fixture(autouse=True)
def _prompt_falso(monkeypatch):
    monkeypatch.setattr(rf, "cargar_prompt", lambda nombre: "SISTEMA FIJO")


def _revisor(pedir):
    return RevisorCarrusel(
        None, None, {}, {}, FUENTE, revisar_codigo=lambda *a: [], revisar_fidelidad=rf.revisar_fidelidad,
        con_ids=lambda hs, primer_numero=1: [{"slide": h.slide, "payload": {"evidencia": h.evidencia}} for h in hs],
        pedir=pedir)


def _pasada(revisor, **campos):
    estado = EstadoCarrusel({1: _texto(1, **campos)}, _brief())
    return asyncio.run(revisor(estado, {1}))


def _resp(*juicios):
    return {"afirmaciones": list(juicios)}


def _veredictos(revision):
    return [v["payload"]["veredicto"] for v in revision.verificaciones]


def test_sin_cambios_no_llama_y_emite_los_mismos_veredictos():
    pedir = PedirFalso(_resp(_a(1), _a(2, veredicto="no_respaldada", cita=None)))
    revisor = _revisor(pedir)
    primera = _pasada(revisor, titulo=A, cuerpo=B)
    segunda = _pasada(revisor, titulo=A, cuerpo=B)
    assert len(pedir.llamadas) == 1
    # El rechazo también se conserva: nunca se vuelve verde sin cambiar el texto. Los eventos salen de nuevo.
    assert segunda == primera and _veredictos(segunda) == ["respaldada", "no_respaldada"]
    assert len(segunda.hallazgos) == 1


def test_solo_viaja_la_frase_que_cambio_y_las_demas_van_como_contexto():
    pedir = PedirFalso(_resp(_a(1), _a(2)), _resp(_a(1, veredicto="contradice"), _a(2, veredicto="contradice")))
    revisor = _revisor(pedir)
    _pasada(revisor, titulo=A, cuerpo=B)
    segunda = _pasada(revisor, titulo=A, cuerpo=C)
    usuario = pedir.llamadas[1][1]
    assert f"2. [cuerpo] {C}" in usuario and "1. [titulo]" not in usuario and f"- {A}" in usuario
    assert rf.contar_frases(usuario) == 1
    # El juicio sobre la frase 1, que no se pidió, se ignora.
    assert _veredictos(segunda) == ["respaldada", "contradice"]


def test_una_cita_rechazada_se_vuelve_a_pedir():
    pedir = PedirFalso(_resp(_a(1, cita="inventada")), _resp(_a(1, cita="inventada")), _resp(_a(1)))
    revisor = _revisor(pedir)
    assert _veredictos(_pasada(revisor, titulo=A)) == ["no_verificada"]
    assert _veredictos(_pasada(revisor, titulo=A)) == ["respaldada"]


def test_un_run_reanudado_recuerda_los_veredictos_de_sus_eventos():
    antes = _revisor(PedirFalso(_resp(_a(1))))
    eventos = [{**v, "tipo": "verificacion_fidelidad"} for v in _pasada(antes, titulo=A).verificaciones]
    pedir = PedirFalso(_resp())
    despues = _revisor(pedir)
    despues.recordar([{"tipo": "run_iniciada", "payload": {}}, *eventos])
    assert _veredictos(_pasada(despues, titulo=A)) == ["respaldada"] and not pedir.llamadas


def test_la_oracion_literal_la_aprueba_el_codigo_con_su_cita():
    pedir = PedirFalso(_resp())
    (v,) = _pasada(_revisor(pedir), titulo=CITA_P0).verificaciones
    cita = v["payload"]["cita"]
    assert not pedir.llamadas and v["payload"]["motivo"] == rf.MOTIVO_LITERAL
    assert FUENTE.texto[cita["inicio"]:cita["fin"]] == cita["fragmento"] == CITA_P0


@pytest.mark.parametrize("fuente, frase", [
    ("No es cierto que el curso dura seis semanas.", "el curso dura seis semanas."),  # pierde la negación
    ("El curso dura seis semanas si hay cupo.", "El curso dura seis semanas"),  # pierde la condición
    ("El curso no\ndura seis semanas en total.", "dura seis semanas en total."),  # renglón cortado de un PDF
    ("Cuesta 1.5 millones de pesos al año.", "5 millones de pesos al año."),
    ("Son aprox. 5 personas por cada equipo.", "5 personas por cada equipo."),
    ("¿El curso dura seis semanas?", "¿El curso dura seis semanas?"),
    ("Hola. Usalo ya.", "Usalo ya."),  # demasiado corta
])
def test_un_trozo_de_oracion_no_cuenta_como_literal(fuente, frase):
    frag = SimpleNamespace(indice=0, texto=fuente, inicio=0)
    assert rf._literal_de_la_fuente(1, rf.Frase(1, "titulo", frase), [frag], fuente) is None


def test_una_oracion_de_otro_fragmento_no_vale_como_literal():
    pedir = PedirFalso(_resp(_a(1, veredicto="no_respaldada", cita=None)))
    revision = _pasada(_revisor(pedir), titulo="El Scrum Master ayuda al equipo.")
    assert len(pedir.llamadas) == 1 and _veredictos(revision) == ["no_respaldada"]


def test_agrupar_cuenta_solo_los_slides_pendientes():
    v = [(n, {"titulo": A}, []) for n in range(1, 6)]
    resueltas = {1: {}, 2: {1: "x"}, 3: {}, 4: {}, 5: {1: "x"}}
    grupos = rf._agrupar(v, resueltas, 2)
    assert [([s for s, *_ in g], n) for g, n in grupos] == [([1, 2, 3], 2), ([4, 5], 1)]


def test_la_medicion_separa_creacion_y_reverificacion():
    medidor = _Medidor("r", cliente=None, reloj=lambda: 0.0)
    medidor.etapas = [_Etapa("redactor_slide_1", 1, True, 1, 0.5, 1000), _Etapa("revisor_1", 1, True, 2, 3.0, 6000)]
    medidor.cerrar_creacion()
    medidor.etapas += [_Etapa("corrector_1", 1, True, 1, 0.0, 800), _Etapa("revisor_2", 1, True, 1, 20.0, 2000)]
    o = medidor.operativa(None)
    assert o["creacion"] == {"tokens": 7000, "llamadas": 3, "espera_cupo_seg": 3.5,
                             "revisor": {"tokens": 6000, "llamadas": 2, "espera_cupo_seg": 3.0}}
    assert o["reverificacion"]["tokens"] == 2800 and o["reverificacion"]["revisor"]["tokens"] == 2000
    assert o["tokens"] == o["creacion"]["tokens"] + o["reverificacion"]["tokens"]
