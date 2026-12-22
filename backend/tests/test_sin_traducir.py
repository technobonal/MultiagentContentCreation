"""Copias de la fuente sin traducir (2026-12-22, run_55b92078): el revisor de fidelidad las daba por buenas porque
están literales en la fuente. Si el carrusel traduce, una frase idéntica a la fuente no está traducida."""

from app.agentes.redactor import TextoSlide
from app.agentes.revisor_codigo import comprobar_sin_traducir

FUENTE_EN = ("RESIDENCES BUILDING CONFIGURATION picaoso cenamies TOTAL 268. YOUR OWN SPACE: the freedom to shape "
             "every single moment your way, and the time to move with the rhythm of your life.")
ES = {"fuente": {"idioma_salida": "es"}}


def _slide(n_slide, **campos):
    return TextoSlide(n_slide, campos, (), "", False)


def test_marca_el_titulo_en_ingles_y_la_basura_del_pdf_copiados_de_la_fuente():
    textos = [_slide(3, numero="268", titulo="BUILDING CONFIGURATION", cuerpo="picaoso cenamies TOTAL 268")]
    hallazgos = comprobar_sin_traducir(textos, ES, FUENTE_EN)
    assert [(h.slide, h.evidencia) for h in hallazgos] == [
        (3, "BUILDING CONFIGURATION"), (3, "picaoso cenamies TOTAL 268")]
    assert all(h.dimension == "idioma" and h.gravedad == "bloqueante" and h.responsable == "redactor" for h in hallazgos)


def test_lo_traducido_una_cifra_sola_y_un_nombre_suelto_no_se_marcan():
    textos = [_slide(2, titulo="Vive a tu ritmo, sin límites", cuerpo="TOTAL 268"), _slide(4, titulo="RESIDENCES")]
    assert comprobar_sin_traducir(textos, ES, FUENTE_EN) == []


def test_con_la_fuente_en_el_mismo_idioma_copiar_es_valido():
    fuente_es = "El taller dura dos horas y se entrega un certificado al final del curso para todos."
    textos = [_slide(1, cuerpo="El taller dura dos horas")]
    assert comprobar_sin_traducir(textos, ES, fuente_es) == []
