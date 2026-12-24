"""Familia Geométrica (base, solo texto): la ficha y el SVG coinciden, el texto se lee sobre la tinta
y la plantilla se puede pedir en modo fijo sin desplazar a la oscura en auto."""
import json
import re
from pathlib import Path

import pytest

from app.agentes.revisor_codigo import razon_contraste
from app.resolution import cargar_fichas, resolver
from app.variantes import elegir_variante

# Acentos (los 4 stops del gradiente aurora) que cambian entre paletas; la base tinta y el texto quedan fijos.
ACENTOS = {"#FF4D9D", "#8B5CF6", "#4C7DFF", "#22D3EE"}
FIJOS = {"#0A0D18", "#FFFFFF", "#F4F6FB", "#C4CBDA", "#2A2F40"}

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
GEOM = "ig_carrusel_pasos_geometrica_6slides"
FICHA = json.loads((CATALOGO / GEOM / "card.json").read_text(encoding="utf-8"))
SVG = (CATALOGO / GEOM / "template.svg").read_text(encoding="utf-8")


def grupo(n: int) -> str:
    inicio = SVG.index(f'<g id="slide-{n}"')
    fin = SVG.index(f'<g id="slide-{n + 1}"') if n < 6 else SVG.index('<g class="molde"')  # los moldes van después del 6
    return SVG[inicio:fin]


def campos_del_svg(n: int) -> dict[str, str]:
    """campo -> color del texto, tal como está escrito en el SVG."""
    patron = r'<foreignObject[^>]*data-campo="\{\{(\w+)\}\}"[^>]*>\s*<div[^>]*color:(#[0-9A-Fa-f]{6});'
    return {m.group(1): m.group(2) for m in re.finditer(patron, grupo(n), re.S)}


@pytest.mark.parametrize("slide", FICHA["slides"], ids=lambda s: f"slide{s['numero']}")
def test_la_ficha_y_el_svg_tienen_los_mismos_campos_de_texto(slide):
    textos = {c["nombre"].strip("{}") for c in slide["campos"] if c["tipo"] != "imagen"}
    assert set(campos_del_svg(slide["numero"])) == textos


@pytest.mark.parametrize("slide", FICHA["slides"], ids=lambda s: f"slide{s['numero']}")
def test_cada_texto_se_lee_sobre_su_fondo(slide):
    fondo = slide["fondo"]
    for campo, color in campos_del_svg(slide["numero"]).items():
        assert razon_contraste(color, fondo) >= 4.5, f"{campo}: {color} sobre {fondo}"


def test_todo_slide_va_sobre_tinta():
    assert {s["fondo"] for s in FICHA["slides"]} == {"#0A0D18"}


def cajas(n: int, etiqueta: str) -> list[tuple[int, int, int, int]]:
    """(x1, y1, x2, y2) de cada <foreignObject> o <image> del slide."""
    patron = rf'<{etiqueta} x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)"'
    return [(x, y, x + w, y + h) for x, y, w, h in (tuple(map(int, m)) for m in re.findall(patron, grupo(n)))]


@pytest.mark.parametrize("n", range(1, 6))
def test_cada_slide_menos_fuentes_tiene_un_hueco_rombico_que_no_pisa_el_texto(n):
    [(fx1, fy1, fx2, fy2)] = cajas(n, "image")
    for tx1, ty1, tx2, ty2 in cajas(n, "foreignObject"):
        assert not (fx1 < tx2 and tx1 < fx2 and fy1 < ty2 and ty1 < fy2), f"la foto pisa el texto {(tx1, ty1, tx2, ty2)}"
    # El recorte rómbico (clipPath) y el contorno visible están presentes.
    assert 'class="hueco-forma"' in grupo(n) and f"url(#recorte-foto-{n})" in grupo(n)


def test_la_primera_variante_es_la_original_sin_reemplazos():
    assert FICHA["variantes"][0]["reemplazos"] == {}


@pytest.mark.parametrize("variante", FICHA["variantes"][1:], ids=lambda v: v["id"])
def test_cada_paleta_remapea_solo_los_acentos_y_no_toca_la_base_ni_el_texto(variante):
    assert set(variante["reemplazos"]) == ACENTOS
    assert FIJOS.isdisjoint(variante["reemplazos"])  # la base tinta y el texto no cambian


@pytest.mark.parametrize("variante", FICHA["variantes"], ids=lambda v: v["id"])
@pytest.mark.parametrize("slide", FICHA["slides"], ids=lambda s: f"slide{s['numero']}")
def test_cada_texto_se_lee_en_cada_paleta(slide, variante):
    def pintar(color):
        return variante["reemplazos"].get(color.upper(), color)

    for campo, color in campos_del_svg(slide["numero"]).items():
        assert razon_contraste(pintar(color), pintar(slide["fondo"])) >= 4.5, f"{campo} en {variante['id']}"


def test_en_automatico_siempre_sale_la_paleta_original_y_las_demas_se_pueden_pedir():
    assert {elegir_variante(FICHA, f"run_{i}").id for i in range(60)} == {FICHA["variantes"][0]["id"]}
    assert all(elegir_variante(FICHA, "run_geo_1", v["id"]).id == v["id"] for v in FICHA["variantes"])


def test_se_puede_pedir_en_modo_fijo_y_no_reemplaza_a_la_de_siempre_en_auto():
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350"}, "fuente": {"idioma_salida": "es"}}
    auto, _ = resolver(entrada, cargar_fichas())
    fija, errores = resolver(entrada | {"diseno": {"plantilla": {"modo": "fijo", "valor": GEOM}}}, cargar_fichas())
    assert auto.plantilla_id != GEOM and errores == [] and fija.plantilla_id == GEOM
