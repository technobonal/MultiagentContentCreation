"""Diseños de fondo oscuro (Bento aurora y Cromo Y2K): misma estructura que Oscuro, ficha y SVG coinciden, el texto
blanco se lee sobre el fondo y las tarjetas, el negro sobre la píldora del CTA en cada paleta, ofrecen todos los
efectos y se pueden pedir en modo fijo sin cambiar lo que elige «Automática»."""
import json
import re
from pathlib import Path

import pytest

from app.agentes.revisor_codigo import razon_contraste
from app.moldes import disponibles
from app.resolution import cargar_fichas, resolver

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
OSCURO = json.loads((CATALOGO / "ig_carrusel_pasos_oscuro_6slides" / "card.json").read_text(encoding="utf-8"))
BLA, NEG = "#FFFFFF", "#0B0B10"
# (plantilla, fondo, tarjeta, colores del degradado claro del CTA)
DISENOS = [
    ("ig_carrusel_pasos_bento_6slides", "#0A0A16", "#15152B", ("#FF8AE6", "#B9A2FF", "#7CEBFA")),
    ("ig_carrusel_pasos_y2k_6slides", "#120A3A", "#1E1458", ("#FF7AD9", "#B79CFF", "#7CF5FF", "#FFF27A")),
]
IDS = [d[0].split("_")[3] for d in DISENOS]


def cargar(pid: str) -> tuple[dict, str]:
    return (json.loads((CATALOGO / pid / "card.json").read_text(encoding="utf-8")),
            (CATALOGO / pid / "template.svg").read_text(encoding="utf-8"))


def grupo(svg: str, n: int) -> str:
    inicio = svg.index(f'<g id="slide-{n}"')
    fin = svg.index(f'<g id="slide-{n + 1}"') if n < 6 else svg.index('<g class="molde"')
    return svg[inicio:fin]


@pytest.mark.parametrize(("pid", "fondo", "tarjeta", "cta"), DISENOS, ids=IDS)
def test_ficha_svg_y_fotos_como_oscuro(pid, fondo, tarjeta, cta):
    ficha, svg = cargar(pid)
    for s, oscuro in zip(ficha["slides"], OSCURO["slides"]):
        textos = {c["nombre"].strip("{}") for c in s["campos"] if c["tipo"] != "imagen"}
        assert set(re.findall(r'<foreignObject[^>]*data-campo="\{\{(\w+)\}\}"', grupo(svg, s["numero"]))) == textos
        assert [c["nombre"] for c in s["campos"]] == [c["nombre"] for c in oscuro["campos"]]
        assert all(cp["hueco"] == co["hueco"] for cp, co in zip(s["campos"], oscuro["campos"]) if cp["tipo"] == "imagen")


@pytest.mark.parametrize(("pid", "fondo", "tarjeta", "cta"), DISENOS, ids=IDS)
def test_moldes_y_todos_los_efectos(pid, fondo, tarjeta, cta):
    ficha, svg = cargar(pid)
    assert disponibles(ficha, None) == {"dato": [3, 4], "comparacion": [3, 4], "lista": [3, 4]}
    assert {"galaxia", "neon"} <= {e["id"] for e in ficha["efectos"]}  # fondo oscuro: todos se leen
    assert 'data-efecto-texto="portada"' in grupo(svg, 1) and 'data-efecto-texto="numero"' in svg


@pytest.mark.parametrize(("pid", "fondo", "tarjeta", "cta"), DISENOS, ids=IDS)
def test_los_textos_se_leen_en_cada_paleta(pid, fondo, tarjeta, cta):
    ficha, svg = cargar(pid)
    assert razon_contraste(BLA, fondo) >= 4.5 and razon_contraste(BLA, tarjeta) >= 4.5
    for v in ficha["variantes"]:
        assert all(razon_contraste(NEG, v["reemplazos"].get(c, c)) >= 4.5 for c in cta), v["id"]
        assert all(de in svg for de in v["reemplazos"]), v["id"]


@pytest.mark.parametrize(("pid", "fondo", "tarjeta", "cta"), DISENOS, ids=IDS)
def test_se_puede_pedir_en_modo_fijo_y_no_cambia_lo_que_elige_auto(pid, fondo, tarjeta, cta):
    for publicacion in (None, "tutorial", "tips", "promocion", "marca", "noticia", "educativo", "infantil"):
        destino = {"red": "instagram", "formato": "carrusel_1080x1350"} | ({"publicacion": publicacion} if publicacion else {})
        auto, _ = resolver({"destino": destino, "fuente": {"idioma_salida": "es"}}, cargar_fichas())
        assert auto.plantilla_id != pid, publicacion
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350"}, "fuente": {"idioma_salida": "es"},
               "diseno": {"plantilla": {"modo": "fijo", "valor": pid}}}
    fija, errores = resolver(entrada, cargar_fichas())
    assert errores == [] and fija.plantilla_id == pid
