"""Familia Manga: misma estructura que Oscuro (cajas, huecos de foto y disposiciones), su ficha coincide con el SVG,
los textos se leen sobre su caja en cada paleta y se puede pedir en modo fijo sin desplazar a la de siempre."""
import json
import re
from pathlib import Path

import pytest

from app.agentes.revisor_codigo import razon_contraste
from app.moldes import disponibles
from app.resolution import cargar_fichas, resolver
from app.variantes import elegir_variante

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
MANGA = "ig_carrusel_pasos_manga_6slides"
FICHA = json.loads((CATALOGO / MANGA / "card.json").read_text(encoding="utf-8"))
OSCURO = json.loads((CATALOGO / "ig_carrusel_pasos_oscuro_6slides" / "card.json").read_text(encoding="utf-8"))
SVG = (CATALOGO / MANGA / "template.svg").read_text(encoding="utf-8")
NEG, BLA, AMA = "#0B0A1D", "#FFFFFF", "#22D3EE"


def grupo(n: int) -> str:
    inicio = SVG.index(f'<g id="slide-{n}"')
    fin = SVG.index(f'<g id="slide-{n + 1}"') if n < 6 else SVG.index('<g class="molde"')
    return SVG[inicio:fin]


def campos_del_svg(n: int) -> set[str]:
    return set(re.findall(r'<foreignObject[^>]*data-campo="\{\{(\w+)\}\}"', grupo(n)))


@pytest.mark.parametrize("slide", FICHA["slides"], ids=lambda s: f"slide{s['numero']}")
def test_la_ficha_y_el_svg_tienen_los_mismos_campos_de_texto(slide):
    textos = {c["nombre"].strip("{}") for c in slide["campos"] if c["tipo"] != "imagen"}
    assert campos_del_svg(slide["numero"]) == textos


def test_misma_estructura_que_oscuro_salvo_la_portada_sin_foto():
    """Los huecos de foto y sus disposiciones son los de Oscuro: el reparto de fotos no cambia de plantilla a plantilla."""
    for manga, oscuro in zip(FICHA["slides"], OSCURO["slides"]):
        assert [c["nombre"] for c in manga["campos"]] == [c["nombre"] for c in oscuro["campos"]]
        for cm, co in zip(manga["campos"], oscuro["campos"]):
            if cm["tipo"] == "imagen":
                assert cm["hueco"] == co["hueco"] and cm.get("disposiciones") == co.get("disposiciones")


def test_ofrece_los_tres_moldes_y_los_cuatro_efectos():
    assert disponibles(FICHA, None) == {"dato": [3, 4], "comparacion": [3, 4], "lista": [3, 4]}
    for molde in ("dato", "comparacion", "lista"):
        assert f'data-molde="{molde}"' in SVG
    assert {e["id"] for e in FICHA["efectos"]} == {"marcador", "bloque3d", "corte", "trama", "holografico", "aurora", "neon", "purpurina", "galaxia", "lava", "liquido", "inflado", "peluche", "gelatina", "eclipse"}
    assert 'data-efecto-texto="portada"' in grupo(1) and 'data-efecto-texto="numero"' in SVG


def colores(variante: str) -> dict[str, str]:
    reemplazos = next(v["reemplazos"] for v in FICHA["variantes"] if v["id"] == variante)
    return {c: reemplazos.get(c, c) for c in (NEG, BLA, AMA, "#8B5CF6", "#FF3FB4")}


@pytest.mark.parametrize("variante", [v["id"] for v in FICHA["variantes"]])
def test_los_textos_se_leen_sobre_su_caja_en_cada_paleta(variante):
    """Cuerpos y CTA van en negro sobre cajas blancas; la bajada y el sello, en el acento sobre negro. Los títulos
    llevan contorno negro, así que se leen sobre cualquier fondo."""
    c = colores(variante)
    assert razon_contraste(c[NEG], c[BLA]) >= 4.5
    assert razon_contraste(c[AMA], c[NEG]) >= 4.5
    assert "-webkit-text-stroke:.1em #0B0A1D" in SVG


def test_cada_variante_cambia_colores_que_existen_en_el_svg():
    for v in FICHA["variantes"]:
        for de in v["reemplazos"]:
            assert de in SVG, f"{v['id']}: {de}"


def test_el_mismo_run_da_la_misma_paleta():
    assert elegir_variante(FICHA, "run_manga_1") == elegir_variante(FICHA, "run_manga_1")


def test_se_puede_pedir_en_modo_fijo_y_no_reemplaza_a_la_de_siempre_en_auto():
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350"}, "fuente": {"idioma_salida": "es"}}
    auto, _ = resolver(entrada, cargar_fichas())
    fija, errores = resolver(entrada | {"diseno": {"plantilla": {"modo": "fijo", "valor": MANGA}}}, cargar_fichas())
    assert auto.plantilla_id != MANGA and errores == [] and fija.plantilla_id == MANGA


@pytest.mark.parametrize(("publicacion", "esperada"), [
    ("tutorial", "ig_carrusel_pasos_oscuro_6slides"),  # la de siempre, si también se recomienda
    ("promocion", "ig_carrusel_pasos_geometrica_6slides"),
    ("marca", "ig_carrusel_pasos_capsula_6slides"),  # entre las recomendadas, orden por id
])
def test_en_auto_gana_un_diseno_recomendado_para_el_tipo_de_publicacion(publicacion, esperada):
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350", "publicacion": publicacion},
               "fuente": {"idioma_salida": "es"}}
    auto, errores = resolver(entrada, cargar_fichas())
    assert errores == [] and auto.plantilla_id == esperada


def test_con_plantilla_fija_el_tipo_de_publicacion_no_cambia_nada():
    entrada = {"destino": {"red": "instagram", "formato": "carrusel_1080x1350", "publicacion": "promocion"},
               "fuente": {"idioma_salida": "es"}, "diseno": {"plantilla": {"modo": "fijo", "valor": MANGA}}}
    fija, errores = resolver(entrada, cargar_fichas())
    assert errores == [] and fija.plantilla_id == MANGA
