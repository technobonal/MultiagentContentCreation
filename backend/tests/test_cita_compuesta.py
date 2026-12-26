"""UX4 · Una cita que une varios trozos vale solo si TODOS están tal cual en los fragmentos del slide."""

import pytest

from app.agentes.revisor_fidelidad import CITA_MAX_CHARS, MOTIVO_CITA_FUERA, _localizar_cita_y_resto, _normalizar_afirmacion
from app.fuentes.cargador_fuente import Fragmento

LISTA = (
    "Son derechos: I. Recibir servicios integrales de salud; II. Acceso igualitario a la atención; "
    "III. Trato digno, respetuoso y atención de calidad; " + "IV. Recibir los medicamentos que sean necesarios " * 6 + "; "
    "V. Decidir libremente sobre su atención. El hospital no cobra la primera consulta a nadie. No se entregan recetas por teléfono."
)
OTRO = "La cirugía estética queda fuera de la cobertura."
FUENTE = LISTA + "\n\n" + OTRO
F0 = Fragmento(0, 0, len(LISTA), LISTA)
F1 = Fragmento(1, len(LISTA) + 2, len(FUENTE), OTRO)


@pytest.mark.parametrize("cita", [
    "I. Recibir servicios integrales de salud; V. Decidir libremente sobre su atención",
    "V. Decidir libremente sobre su atención; I. Recibir servicios integrales de salud;",  # el orden no cambia lo que dice
    "I. Recibir servicios integrales de salud ... V. Decidir libremente sobre su atención",
    "Recibir servicios integrales de salud… y Decidir libremente sobre su atención",  # la «y» la puso el modelo
    "I. Recibir servicios integrales de salud\nV. Decidir libremente sobre su atención",
])
def test_puntos_de_una_lista_valen_y_todos_quedan_a_la_vista(cita):
    c, resto = _localizar_cita_y_resto(cita, [F0])
    assert FUENTE[c["inicio"]:c["fin"]] == c["fragmento"] and set(c) == {"fragmento", "inicio", "fin"}
    assert len(resto) == 1 and all(r in FUENTE for r in resto)


@pytest.mark.parametrize("cita", [
    "I. Recibir servicios integrales de salud; VI. Vacunas gratis para todos",  # un punto inventado
    "I. Recibir servicios integrales de salud; La cirugía estética queda fuera de la cobertura",  # de otro slide
    "I. Recibir servicios integrales de salud; cobra la primera consulta a nadie",  # omitió el «no»
    "I. Recibir servicios integrales de salud; entregan recetas por teléfono",  # omitió el «No se»
    "I. Recibir servicios integrales de salud ... su atención",  # palabras sueltas
    "salud; atención",
    None,
])
def test_un_solo_trozo_que_no_sirve_invalida_la_cita_entera(cita):
    assert _localizar_cita_y_resto(cita, [F0]) == (None, [])


SALUD = ("VII. Contar con su expediente clínico; VIII. Decidir libremente sobre su atención; XVIII. Ser atendido. "
         "La salud ha sido definida por la OMS no sólo como la ausencia de enfermedad, sino como un estado de bienestar.")


@pytest.mark.parametrize("cita,vale", [
    ("VII. Contar con su expediente clínico; VIII. Decidir libremente sobre su atención;", True),  # run_f392f26b
    ("VII. Contar con su expediente clínico... XVIII. Ser atendido", True),
    ("la salud ha sido definida ... como un estado de bienestar", True),  # «no sólo… sino» no niega
    ("la salud ha sido definida ... sólo como la ausencia de enfermedad", False),  # acá sí falta el «no»
])
def test_numeros_romanos_y_no_solo(cita, vale):
    assert (_localizar_cita_y_resto(cita, [Fragmento(0, 0, len(SALUD), SALUD)])[0] is not None) is vale


def test_un_parrafo_literal_mas_largo_que_el_tope_se_muestra_por_partes():
    cita = LISTA[LISTA.index("I. Recibir"):]
    assert len(cita) > CITA_MAX_CHARS
    c, resto = _localizar_cita_y_resto(cita, [F0])
    assert len(c["fragmento"]) <= CITA_MAX_CHARS and FUENTE[c["inicio"]:c["fin"]] == c["fragmento"] and resto


def test_el_veredicto_del_revisor_se_respeta_y_el_motivo_muestra_lo_demas():
    crudo = {"tipo": "factual", "veredicto": "respaldada", "motivo": "Lo dice la lista.",
             "cita": "I. Recibir servicios integrales de salud; V. Decidir libremente sobre su atención"}
    a = _normalizar_afirmacion(crudo, 3, 1, [F0], "Tienes atención integral y decides tú.")
    assert a.veredicto == "respaldada"
    assert a.motivo == "Lo dice la lista. La fuente también dice: «V. Decidir libremente sobre su atención»" or \
        a.motivo == "Lo dice la lista. La fuente también dice: «I. Recibir servicios integrales de salud»"
    parcial = _normalizar_afirmacion({**crudo, "veredicto": "parcialmente_respaldada"}, 3, 1, [F0], "Algo más.")
    assert parcial.veredicto == "parcialmente_respaldada"  # comprobar la cita no convierte un parcial en verde


def test_trozos_de_fragmentos_no_asignados_siguen_sin_verificar_y_se_dice_por_que():
    crudo = {"tipo": "factual", "veredicto": "respaldada", "motivo": "ok",
             "cita": "I. Recibir servicios integrales de salud; La cirugía estética queda fuera de la cobertura"}
    a = _normalizar_afirmacion(crudo, 3, 1, [F0], "Algo.", [F0, F1])
    assert a.veredicto == "no_verificada" and a.cita is None and a.motivo.startswith(MOTIVO_CITA_FUERA)
