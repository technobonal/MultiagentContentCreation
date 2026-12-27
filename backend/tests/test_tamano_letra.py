"""TL2 · Con letra grande, el texto se escribe más corto: `ficha_con_tamano` baja los límites de la ficha."""

import copy

import pytest

from app.variantes import ficha_con_tamano

FICHA = {"slides": [
    {"numero": 1, "campos": [
        {"nombre": "{{titulo}}", "longitud_max": 60},
        {"nombre": "{{subtitulo}}", "longitud_max": 120},
        {"nombre": "{{imagen_portada}}", "disposiciones": [{"id": "alta", "elementos": [
            {"campo": "titulo", "longitud_max": 40}, {"campo": "subtitulo", "longitud_max": 50}, {"campo": "imagen_portada"}]}]},
    ]},
    {"numero": 3, "campos": [{"nombre": "{{titulo}}", "longitud_max": 60}, {"nombre": "{{cuerpo}}", "longitud_max": 220}]},
    {"numero": 6, "campos": [{"nombre": "{{titulo}}", "longitud_max": 60}]},
]}


def _limites(ficha: dict, slide: int) -> list:
    return [c.get("longitud_max") for c in ficha["slides"][slide]["campos"]]


@pytest.mark.parametrize("tamano", [None, "mediana", "pequena"])
def test_sin_letra_grande_la_ficha_es_la_misma(tamano):
    assert ficha_con_tamano(FICHA, tamano) is FICHA


def test_letra_grande_baja_los_limites_sin_tocar_la_original():
    original = copy.deepcopy(FICHA)
    nueva = ficha_con_tamano(FICHA, "grande")
    assert _limites(nueva, 0)[:2] == [36, 70]
    assert _limites(nueva, 1) == [42, 150]
    assert _limites(nueva, 2) == [60]  # las fuentes no cambian
    assert FICHA == original


def test_las_disposiciones_tambien_bajan_y_nunca_suben():
    elementos = ficha_con_tamano(FICHA, "grande")["slides"][0]["campos"][2]["disposiciones"][0]["elementos"]
    assert [e.get("longitud_max") for e in elementos] == [36, 50, None]


@pytest.mark.parametrize("efecto", ["inflado", "peluche", "gelatina"])
def test_una_letra_ancha_lleva_titulos_mas_cortos(efecto):
    nueva = ficha_con_tamano(FICHA, "grande", efecto)
    assert (_limites(nueva, 0)[0], _limites(nueva, 1)[0]) == (30, 36)
