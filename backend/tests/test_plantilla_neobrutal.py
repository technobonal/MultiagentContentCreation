"""Familia Neo-brutalista: misma estructura que Oscuro (cajas, huecos de foto y disposiciones), su ficha coincide con el
SVG, los textos negros se leen sobre cada fondo en cada paleta y se puede pedir en modo fijo."""
import json
import re
from pathlib import Path

import pytest

from app.agentes.revisor_codigo import razon_contraste
from app.moldes import disponibles
from app.resolution import cargar_fichas, resolver

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
NEOBRUTAL = "ig_carrusel_pasos_neobrutal_6slides"
FICHA = json.loads((CATALOGO / NEOBRUTAL / "card.json").read_text(encoding="utf-8"))
OSCURO = json.loads((CATALOGO / "ig_carrusel_pasos_oscuro_6slides" / "card.json").read_text(encoding="utf-8"))
SVG = (CATALOGO / NEOBRUTAL / "template.svg").read_text(encoding="utf-8")
NEG, BLA = "#0B0B10", "#FFFFFF"


def grupo(n: int) -> str:
    inicio = SVG.index(f'<g id="slide-{n}"')
    fin = SVG.index(f'<g id="slide-{n + 1}"') if n < 6 else SVG.index('<g class="molde"')
    return SVG[inicio:fin]


@pytest.mark.parametrize("slide", FICHA["slides"], ids=lambda s: f"slide{s['numero']}")
def test_la_ficha_y_el_svg_tienen_los_mismos_campos_de_texto(slide):
    textos = {c["nombre"].strip("{}") for c in slide["campos"] if c["tipo"] != "imagen"}
    assert set(re.findall(r'<foreignObject[^>]*data-campo="\{\{(\w+)\}\}"', grupo(slide["numero"]))) == textos


def test_misma_estructura_de_fotos_que_oscuro():
    for nb, oscuro in zip(FICHA["slides"], OSCURO["slides"]):
        assert [c["nombre"] for c in nb["campos"]] == [c["nombre"] for c in oscuro["campos"]]
        for cn, co in zip(nb["campos"], oscuro["campos"]):
            if cn["tipo"] == "imagen":
                assert cn["hueco"] == co["hueco"]


def test_ofrece_los_tres_moldes_y_el_efecto_de_portada_y_numero():
    assert disponibles(FICHA, None) == {"dato": [3, 4], "comparacion": [3, 4], "lista": [3, 4]}
    assert 'data-efecto-texto="portada"' in grupo(1) and 'data-efecto-texto="numero"' in SVG


@pytest.mark.parametrize("variante", [v["id"] for v in FICHA["variantes"]])
def test_el_texto_negro_se_lee_sobre_cada_fondo_en_cada_paleta(variante):
    """Títulos y textos van en negro sobre el fondo plano del slide (o sobre cajas blancas)."""
    reemplazos = next(v["reemplazos"] for v in FICHA["variantes"] if v["id"] == variante)
    fondos = {reemplazos.get(s["fondo"], s["fondo"]) for s in FICHA["slides"]}
    assert all(razon_contraste(NEG, f) >= 4.5 for f in fondos | {BLA}), fondos


def test_cada_variante_cambia_colores_que_existen_en_el_svg():
    for v in FICHA["variantes"]:
        assert all(de in SVG for de in v["reemplazos"]), v["id"]


def test_se_puede_pedir_en_modo_fijo_y_no_reemplaza_a_la_de_siempre_en_auto():
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350"}, "fuente": {"idioma_salida": "es"}}
    auto, _ = resolver(entrada, cargar_fichas())
    fija, errores = resolver(entrada | {"diseno": {"plantilla": {"modo": "fijo", "valor": NEOBRUTAL}}}, cargar_fichas())
    assert auto.plantilla_id != NEOBRUTAL and errores == [] and fija.plantilla_id == NEOBRUTAL
