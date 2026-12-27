"""El origen de un trayecto («desde…») que la fuente no dice no puede quedar como respaldado (run_1f797106)."""

import pytest

from app.agentes.revisor_fidelidad import hallazgo_de_afirmacion, origen_inventado, _normalizar_afirmacion
from app.fuentes.cargador_fuente import Fragmento

CITA = "15 MIN TO GLOBAL VILLAGE AND DUBAI OUTLET MALL"


@pytest.mark.parametrize("frase", [
    "Tiempo estimado para llegar a Global Village y Dubai Outlet Mall desde el nuevo distrito tecnológico.",
    "15 minutos a Global Village desde Downtown",
    "15 minutos até o Global Village a partir do centro",
])
def test_un_origen_que_la_cita_no_dice_se_senala(frase):
    assert origen_inventado(frase, CITA)


@pytest.mark.parametrize("frase, cita", [
    ("15 minutos a Global Village", CITA),
    ("A 15 minutos de Global Village desde tu hogar", CITA),
    ("A 20 minutos desde Downtown", "20 MINUTES FROM DOWNTOWN"),
    ("Desde el estudio de podcast hasta la piscina, tú eliges.", "PODCAST STUDIO"),
    ("Viviendas desde 566 pies, a minutos del centro", "1 BEDROOM 227 566-753"),
])
def test_lo_que_la_fuente_dice_o_no_es_un_trayecto_pasa(frase, cita):
    assert origen_inventado(frase, cita) is None


def test_el_veredicto_baja_a_parcial_y_abre_un_hallazgo_para_el_redactor():
    fragmento = Fragmento(indice=0, inicio=0, fin=len(CITA), texto=CITA)
    crudo = {"tipo": "factual", "veredicto": "respaldada", "cita": CITA, "motivo": "Coincide."}
    a = _normalizar_afirmacion(crudo, 3, 1, [fragmento], "Tiempo para llegar a Global Village desde el distrito tecnológico.")
    assert a.veredicto == "parcialmente_respaldada" and "desde el distrito tecnológico" in a.motivo
    hallazgo = hallazgo_de_afirmacion(a)
    assert hallazgo is not None and hallazgo.responsable == "redactor"
