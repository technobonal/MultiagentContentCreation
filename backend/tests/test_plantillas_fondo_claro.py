"""Diseños de fondo claro y saturado (Neo-brutalista, Collage pop y Aventura Kira): misma estructura que Oscuro (cajas, huecos de foto
y disposiciones), su ficha coincide con el SVG, el texto negro se lee sobre cada fondo en cada paleta, no ofrecen los
efectos de letra clara y se pueden pedir en modo fijo sin desplazar a la de siempre."""
import json
import re
from pathlib import Path

import pytest

from app.agentes.revisor_codigo import razon_contraste
from app.moldes import disponibles
from app.resolution import cargar_fichas, resolver

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
PLANTILLAS = ["ig_carrusel_pasos_neobrutal_6slides", "ig_carrusel_pasos_collage_6slides", "ig_carrusel_pasos_kira_6slides"]
OSCURO = json.loads((CATALOGO / "ig_carrusel_pasos_oscuro_6slides" / "card.json").read_text(encoding="utf-8"))
NEG, BLA = "#0B0B10", "#FFFFFF"


def cargar(pid: str) -> tuple[dict, str]:
    return (json.loads((CATALOGO / pid / "card.json").read_text(encoding="utf-8")),
            (CATALOGO / pid / "template.svg").read_text(encoding="utf-8"))


def grupo(svg: str, n: int) -> str:
    inicio = svg.index(f'<g id="slide-{n}"')
    fin = svg.index(f'<g id="slide-{n + 1}"') if n < 6 else svg.index('<g class="molde"')
    return svg[inicio:fin]


@pytest.mark.parametrize("pid", PLANTILLAS)
def test_la_ficha_y_el_svg_tienen_los_mismos_campos_de_texto(pid):
    ficha, svg = cargar(pid)
    for s in ficha["slides"]:
        textos = {c["nombre"].strip("{}") for c in s["campos"] if c["tipo"] != "imagen"}
        assert set(re.findall(r'<foreignObject[^>]*data-campo="\{\{(\w+)\}\}"', grupo(svg, s["numero"]))) == textos


@pytest.mark.parametrize("pid", PLANTILLAS)
def test_misma_estructura_de_fotos_que_oscuro(pid):
    ficha, _ = cargar(pid)
    for propia, oscuro in zip(ficha["slides"], OSCURO["slides"]):
        assert [c["nombre"] for c in propia["campos"]] == [c["nombre"] for c in oscuro["campos"]]
        for cp, co in zip(propia["campos"], oscuro["campos"]):
            if cp["tipo"] == "imagen":
                assert cp["hueco"] == co["hueco"]


@pytest.mark.parametrize("pid", PLANTILLAS)
def test_moldes_y_efectos_sin_letra_clara(pid):
    ficha, svg = cargar(pid)
    assert disponibles(ficha, None) == {"dato": [3, 4], "comparacion": [3, 4], "lista": [3, 4]}
    assert 'data-efecto-texto="portada"' in grupo(svg, 1) and 'data-efecto-texto="numero"' in svg
    ids = {e["id"] for e in ficha["efectos"]}
    assert "galaxia" not in ids and "neon" not in ids and {"holografico", "aurora", "lava"} <= ids


@pytest.mark.parametrize("pid", PLANTILLAS)
def test_el_texto_negro_se_lee_sobre_cada_fondo_en_cada_paleta(pid):
    ficha, _ = cargar(pid)
    for v in ficha["variantes"]:
        fondos = {v["reemplazos"].get(s["fondo"], s["fondo"]) for s in ficha["slides"]}
        assert all(razon_contraste(NEG, f) >= 4.5 for f in fondos | {BLA}), (v["id"], fondos)


@pytest.mark.parametrize("pid", PLANTILLAS)
def test_cada_variante_cambia_colores_que_existen_en_el_svg(pid):
    ficha, svg = cargar(pid)
    for v in ficha["variantes"]:
        assert all(de in svg for de in v["reemplazos"]), v["id"]


def test_educativo_e_infantil_eligen_aventura_kira_en_auto_y_recomiendan_tambien_collage():
    for publicacion in ("educativo", "infantil"):
        destino = {"red": "instagram", "formato": "carrusel_1080x1350", "publicacion": publicacion}
        auto, errores = resolver({"destino": destino, "fuente": {"idioma_salida": "es"}}, cargar_fichas())
        assert errores == [] and auto.plantilla_id == "ig_carrusel_pasos_kira_6slides", publicacion
        assert publicacion in cargar("ig_carrusel_pasos_collage_6slides")[0]["ideal_para"]  # recomendada también


@pytest.mark.parametrize("pid", PLANTILLAS)
def test_se_puede_pedir_en_modo_fijo_y_no_reemplaza_a_la_de_siempre_en_auto(pid):
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350"}, "fuente": {"idioma_salida": "es"}}
    auto, _ = resolver(entrada, cargar_fichas())
    fija, errores = resolver(entrada | {"diseno": {"plantilla": {"modo": "fijo", "valor": pid}}}, cargar_fichas())
    assert auto.plantilla_id != pid and errores == [] and fija.plantilla_id == pid


DISENOS_SIN_BLANCO = ["neobrutal", "collage", "kira", "manga"]


def _svg(diseno: str) -> str:
    return (CATALOGO / f"ig_carrusel_pasos_{diseno}_6slides" / "template.svg").read_text(encoding="utf-8")


@pytest.mark.parametrize("diseno", DISENOS_SIN_BLANCO)
def test_ninguna_caja_de_texto_es_blanca(diseno):
    """Pedido de Frank (2026-12-25). Blanco solo: el hueco punteado de una foto que falta y el progreso translúcido."""
    rects = re.findall(r'<rect[^>]*fill="(?:#FFFFFF|#FFF8EC)"[^>]*>', _svg(diseno))
    assert [r for r in rects if "stroke-dasharray" not in r and 'height="12"' not in r] == []
    assert not re.search(r'<g fill="(?:#FFFFFF|#FFF8EC)"', _svg(diseno))  # casillas de la lista


@pytest.mark.parametrize("diseno", ["neobrutal", "collage", "kira", "y2k"])
def test_las_figuras_de_arriba_esquivan_el_titulo(diseno):
    """run_2f3d7730: con foto el título sube y caía sobre el «02»; `data-adorno` deja que el lienzo mueva las figuras."""
    for n in (1, 2, 3, 4, 5):
        assert 'data-adorno="titulo"' in grupo(_svg(diseno), n), n


def test_las_estrellas_de_manga_esquivan_el_titulo():
    """La estrella con su número («01», «02») sube y se achica junta cuando la foto levanta el título."""
    for n in (3, 4):
        adorno = grupo(_svg("manga"), n).split('<g data-adorno="titulo"', 1)[1].split("</g>", 1)[0]
        assert "<polygon" in adorno and f">0{n - 2}</text>" in adorno, n
