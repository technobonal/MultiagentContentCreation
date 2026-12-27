"""run_6b3f2657: un texto literal de la fuente puede no decir nada (restos de un mapa o una tabla del PDF)."""
from types import SimpleNamespace

import pytest

from app.agentes.redactor import TextoSlide
from app.agentes.revisor_codigo import comprobar_texto_roto, oracion_usable, texto_roto

FICHA = {"slides": [{"numero": 4, "campos": [
    {"nombre": "{{titulo}}", "tipo": "texto", "origen_valor": "llm", "longitud_max": 60, "obligatorio": True}]}]}


@pytest.mark.parametrize("texto", [
    "motor city dubai 20 a downtown y", "MOTOR CITY DUBAI 20 TO DOWNTOWN AND", "dhabi dubai palma de jumeirah 直 árabe",
])
def test_texto_roto(texto):
    assert texto_roto(texto) and not oracion_usable(texto)
    (h,) = comprobar_texto_roto(SimpleNamespace(ficha=FICHA), [TextoSlide(4, {"titulo": texto}, (), "m", False)])
    assert (h.dimension, h.gravedad, h.responsable) == ("claridad", "mayor", "redactor")


@pytest.mark.parametrize("texto", [
    "Doce modos para tu ritmo", "Alimentos ricos en vitamina A", "Tu plan B: son solo dos", "Mide 5 µm y cuesta 3 €",
    "São três opções para você", "¿Te animas?", "20 minutos",
])
def test_un_texto_normal_no_se_marca(texto):
    assert texto_roto(texto) is None


@pytest.mark.parametrize("texto, sirve", [
    ("A HOME SHOULD GIVE YOU MORE ROOM FOR THE LIFE YOU WANT TO LIVE", True),
    ("El taller dura dos horas.", True),
    ("picaoso cenamies TOTAL 268", False),
    ("La planificación familiar; VI.", False),
    ("DUBAI LAND TO BUSINESS BAY", False),
    ("SAUNA GYM WITH AI TRAINER DISPLAYS", False),
    ("LEAVING YOU WITH THE FREEDOM TO SHAPE,", False),
])
def test_que_oracion_de_la_fuente_se_puede_publicar_sola(texto, sirve):
    assert oracion_usable(texto) is sirve
