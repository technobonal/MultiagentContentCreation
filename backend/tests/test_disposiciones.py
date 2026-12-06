"""F3 · Disposiciones por slide: la ficha que lee el redactor y el payload que mueve el lienzo (plantilla Oscuro)."""

import json
from pathlib import Path

import pytest

from app.agentes.foto_de_fuente import FotoPreparada, huecos_de_ficha
from app.runs.orquestador_real import _payload_disposicion, ficha_con_disposiciones

CARD = Path(__file__).resolve().parents[2] / "templates" / "catalog" / "ig_carrusel_pasos_oscuro_6slides" / "card.json"
FICHA = json.loads(CARD.read_text(encoding="utf-8"))
LIENZO_ALTO, MARGEN_ARRIBA, BARRA_PROGRESO = 1350, 120, 1150


def foto(disposicion):
    return FotoPreparada(b"\xff\xd8x", "image/jpeg", 1, "Foto", disposicion=disposicion)


def campo(ficha, slide, nombre):
    s = next(s for s in ficha["slides"] if s["numero"] == slide)
    return next(c for c in s["campos"] if c["nombre"] == nombre)


def test_la_disposicion_elegida_cambia_los_limites_de_texto_y_el_hueco_sin_tocar_la_plantilla():
    huecos = huecos_de_ficha(FICHA)
    nueva = ficha_con_disposiciones(FICHA, huecos, {"imagen_apoyo_3": foto("alta"), "imagen_portada": foto("base")})
    cuerpo = campo(nueva, 3, "{{cuerpo}}")
    assert (cuerpo["lineas_max"], cuerpo["longitud_max"]) == (2, 73)
    assert campo(nueva, 3, "{{imagen_apoyo_3}}")["hueco"]["alto"] == 620
    # La base y los slides sin foto quedan como en la plantilla; la ficha original no se toca.
    assert campo(nueva, 1, "{{titulo}}") == campo(FICHA, 1, "{{titulo}}")
    assert campo(nueva, 4, "{{cuerpo}}") == campo(FICHA, 4, "{{cuerpo}}")
    assert campo(FICHA, 3, "{{cuerpo}}")["lineas_max"] != 2


def test_el_payload_lleva_los_campos_sin_llaves_y_la_base_no_lleva_nada():
    p = _payload_disposicion(FICHA, 5, "imagen_cierre", "media")
    assert p["id"] == "media"
    assert {e["campo"] for e in p["elementos"]} == {"titulo", "cta", "imagen_cierre"}
    assert next(e for e in p["elementos"] if e["campo"] == "imagen_cierre") == {"campo": "imagen_cierre", "y": 610, "alto": 520}
    assert _payload_disposicion(FICHA, 5, "imagen_cierre", "base") is None


DISPOSICIONES = [
    (s["numero"], c["nombre"], d)
    for s in FICHA["slides"] for c in s.get("campos", []) for d in c.get("disposiciones", [])
]


@pytest.mark.parametrize("slide, imagen, disposicion", DISPOSICIONES, ids=lambda v: v["id"] if isinstance(v, dict) else str(v))
def test_cada_disposicion_entra_en_el_lienzo_sin_pisarse(slide, imagen, disposicion):
    elementos = sorted(disposicion["elementos"], key=lambda e: e["y"])
    for e in elementos:  # entre el margen de arriba y la barra de progreso
        assert MARGEN_ARRIBA <= e["y"] and e["y"] + e["alto"] <= BARRA_PROGRESO
    for a, b in zip(elementos, elementos[1:]):  # sin solaparse
        assert a["y"] + a["alto"] <= b["y"], (a["campo"], b["campo"])
    foto_el = next(e for e in elementos if e["campo"] == imagen)
    assert foto_el["alto"] == disposicion["hueco"]["alto"]
