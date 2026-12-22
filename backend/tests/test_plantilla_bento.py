"""Bento aurora: misma estructura que Oscuro, ficha y SVG coinciden, el texto blanco se lee sobre la tinta y las
tarjetas, el negro sobre la píldora aurora del CTA en cada paleta, y se puede pedir en modo fijo."""
import json
import re
from pathlib import Path

import pytest

from app.agentes.revisor_codigo import razon_contraste
from app.moldes import disponibles
from app.resolution import cargar_fichas, resolver

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
BENTO = "ig_carrusel_pasos_bento_6slides"
FICHA = json.loads((CATALOGO / BENTO / "card.json").read_text(encoding="utf-8"))
OSCURO = json.loads((CATALOGO / "ig_carrusel_pasos_oscuro_6slides" / "card.json").read_text(encoding="utf-8"))
SVG = (CATALOGO / BENTO / "template.svg").read_text(encoding="utf-8")
TIN, TAR, BLA, NEG = "#0A0A16", "#15152B", "#FFFFFF", "#0B0B10"
CTA = ("#FF8AE6", "#B9A2FF", "#7CEBFA")  # degradado claro de la píldora del CTA


def grupo(n: int) -> str:
    inicio = SVG.index(f'<g id="slide-{n}"')
    fin = SVG.index(f'<g id="slide-{n + 1}"') if n < 6 else SVG.index('<g class="molde"')
    return SVG[inicio:fin]


def test_la_ficha_y_el_svg_tienen_los_mismos_campos_de_texto():
    for s in FICHA["slides"]:
        textos = {c["nombre"].strip("{}") for c in s["campos"] if c["tipo"] != "imagen"}
        assert set(re.findall(r'<foreignObject[^>]*data-campo="\{\{(\w+)\}\}"', grupo(s["numero"]))) == textos


def test_misma_estructura_de_fotos_que_oscuro():
    for propia, oscuro in zip(FICHA["slides"], OSCURO["slides"]):
        assert [c["nombre"] for c in propia["campos"]] == [c["nombre"] for c in oscuro["campos"]]
        for cp, co in zip(propia["campos"], oscuro["campos"]):
            if cp["tipo"] == "imagen":
                assert cp["hueco"] == co["hueco"]


def test_moldes_y_todos_los_efectos():
    assert disponibles(FICHA, None) == {"dato": [3, 4], "comparacion": [3, 4], "lista": [3, 4]}
    assert {"galaxia", "neon"} <= {e["id"] for e in FICHA["efectos"]}  # fondo oscuro: todos se leen


@pytest.mark.parametrize("variante", [v["id"] for v in FICHA["variantes"]])
def test_los_textos_se_leen_en_cada_paleta(variante):
    reemplazos = next(v["reemplazos"] for v in FICHA["variantes"] if v["id"] == variante)
    assert razon_contraste(BLA, TIN) >= 4.5 and razon_contraste(BLA, TAR) >= 4.5
    assert all(razon_contraste(NEG, reemplazos.get(c, c)) >= 4.5 for c in CTA)


def test_cada_variante_cambia_colores_que_existen_en_el_svg():
    for v in FICHA["variantes"]:
        assert all(de in SVG for de in v["reemplazos"]), v["id"]


def test_se_puede_pedir_en_modo_fijo_y_no_cambia_lo_que_elige_auto():
    for publicacion in (None, "tutorial", "noticia"):
        entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350"}, "fuente": {"idioma_salida": "es"}}
        if publicacion:
            entrada["destino"]["publicacion"] = publicacion
        auto, _ = resolver(entrada, cargar_fichas())
        assert auto.plantilla_id != BENTO
    fija, errores = resolver(entrada | {"diseno": {"plantilla": {"modo": "fijo", "valor": BENTO}}}, cargar_fichas())
    assert errores == [] and fija.plantilla_id == BENTO
