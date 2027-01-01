"""El cierre del carrusel retoma lo contado (título + CTA) y un título cortado se reintenta una vez. Sin red."""
import asyncio
import json
from types import SimpleNamespace

import pytest

from app.agentes.estratega import Brief, brief_con_cierre
from app.agentes.redactor import bloque_cierre, motivos_titulo, redactar_slide, slide_de_cierre, titulo_cortado
from app.resolution import cargar_fichas

CARRUSELES = [f for f in cargar_fichas().values() if len(f["slides"]) > 1]


def _brief(por_slide):
    return Brief("a", "t", por_slide, "m", False)


@pytest.mark.parametrize("titulo", ["Conoce derechos responsabilidades médicas", "Conheça direitos responsabilidades médicas"])
def test_un_titulo_sin_palabras_que_unan_esta_cortado(titulo):
    assert titulo_cortado(titulo, "es") and titulo_cortado(titulo, "pt-BR")
    assert not titulo_cortado(titulo, "en")  # solo en los idiomas cuyas palabras conocemos


@pytest.mark.parametrize("titulo", ["Conoce tus derechos y deberes", "Salud: bienestar integral siempre activo", "Salud integral garantizada",
                                    "Doce modos para tu ritmo de vida", "Viviendas diseñadas con intención", "1 dormitorio: 227 unidades disponibles"])
def test_un_titulo_natural_o_corto_no_se_marca(titulo):
    assert not titulo_cortado(titulo, "es")


def test_sin_titulo_o_con_una_respuesta_rota_no_hay_motivo():
    for dato in (None, [], {}, {"campos": None}, {"campos": {"cta": "Guarda"}}, {"campos": {"titulo": 3}}):
        assert motivos_titulo(dato, "es") == []


@pytest.mark.parametrize("ficha", CARRUSELES, ids=lambda f: f.get("id") or f.get("plantilla_id"))
def test_el_cierre_de_cada_carrusel_es_el_slide_del_cta(ficha):
    assert slide_de_cierre(ficha) == 5


def test_un_poster_no_tiene_cierre():
    assert all(slide_de_cierre(f) is None for f in cargar_fichas().values() if len(f["slides"]) == 1)


def test_el_cierre_usa_los_fragmentos_de_lo_contado_sin_la_portada():
    brief = _brief({1: (0,), 2: (3, 4), 3: (5,), 4: (3,), 5: (9,), 6: (9,)})
    nuevo = brief_con_cierre(brief, 5)
    assert nuevo.fragmentos_por_slide == {**brief.fragmentos_por_slide, 5: (3, 5)}
    assert brief.fragmentos_por_slide[5] == (9,)  # el del estratega no se toca
    assert brief_con_cierre(brief, None) is brief


def test_la_guia_del_cierre_dice_lo_contado_y_solo_va_en_ese_slide():
    ficha = CARRUSELES[0]
    contados = {1: {"titulo": "Tu salud"}, 3: {"numero": "15", "titulo": "minutos al hospital"}, 5: {"titulo": "viejo"}}
    guia = bloque_cierre(ficha, contados, {5})
    assert "«Tu salud»; «15 minutos al hospital»" in guia and "viejo" not in guia
    assert bloque_cierre(ficha, contados, {2, 3}) == "" and bloque_cierre(ficha, {}, {5}) == ""


@pytest.mark.parametrize("segundo, esperado", [("Conoce tus derechos y deberes", "Conoce tus derechos y deberes"),
                                               ("Conoce derechos responsabilidades médicas", "Conoce derechos responsabilidades médicas")])
def test_un_titulo_cortado_se_pide_de_nuevo_una_sola_vez(segundo, esperado):
    pedidos = []

    class Cliente:
        async def completar(self, *args, **kw):
            pedidos.append((args, kw))
            titulo = "Conoce derechos responsabilidades médicas" if len(pedidos) == 1 else segundo
            return SimpleNamespace(texto=json.dumps({"campos": {"titulo": titulo, "cta": "Guarda este carrusel"}, "hechos": []}),
                                   modelo="m", fallback=False, truncada=False, finish_reason="stop")

    fuente = SimpleNamespace(fragmentos=[SimpleNamespace(indice=0, texto="Derechos y deberes.", inicio=0, fin=19)])
    texto = asyncio.run(redactar_slide(Cliente(), {"fuente": {"idioma_salida": "es"}}, SimpleNamespace(ficha=CARRUSELES[0]),
                                       fuente, _brief({5: (0,)}), 5))
    assert (len(pedidos), texto.campos["titulo"]) == (2, esperado)
    assert "le faltan palabras" in str(pedidos[1])
