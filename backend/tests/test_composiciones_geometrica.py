"""Composiciones de la Geométrica (9d-2): rombos (a) vs hexágonos (b); solo cambian las siluetas de los huecos.

Mismo contrato que la Cápsula: la elección es independiente de la paleta y el texto/las fotos no se mueven.
"""
import json
from pathlib import Path
from xml.etree import ElementTree

import pytest

from app import config
from app.events.validador import comprobar_evento
from app.resolution import Resolucion
from app.runs.relleno import construir_guion
from app.variantes import elegir_composicion, elegir_variante

GEOM = Path(__file__).resolve().parents[2] / "templates" / "catalog" / "ig_carrusel_pasos_geometrica_6slides"
FICHA = json.loads((GEOM / "card.json").read_text(encoding="utf-8"))
IDS = [c["id"] for c in FICHA["composiciones"]]
SVG_NS = "{http://www.w3.org/2000/svg}"


def svg_de(composicion: str) -> ElementTree.Element:
    """El SVG como lo deja el lienzo: sin lo marcado para otras composiciones."""
    raiz = ElementTree.parse(GEOM / "template.svg").getroot()
    for padre in list(raiz.iter()):
        for hijo in list(padre):
            if hijo.get("data-composicion") not in (None, composicion):
                padre.remove(hijo)
    return raiz


def sin_siluetas(raiz: ElementTree.Element) -> list[tuple]:
    """Textos y fotos con su caja: lo que ninguna composición puede mover."""
    return [
        (e.tag, e.get("data-campo"), e.get("x"), e.get("y"), e.get("width"), e.get("height"))
        for e in raiz.iter() if e.tag in (f"{SVG_NS}foreignObject", f"{SVG_NS}image")
    ]


def test_las_marcas_del_svg_son_las_composiciones_de_la_ficha():
    raiz = ElementTree.parse(GEOM / "template.svg").getroot()
    assert {e.get("data-composicion") for e in raiz.iter()} - {None} == set(IDS)


@pytest.mark.parametrize("ident", IDS)
def test_cada_composicion_deja_una_sola_silueta_por_hueco(ident):
    raiz = svg_de(ident)
    zonas = [e for e in raiz.iter() if e.get("class") == "zona-foto"]
    recortes = [e for e in raiz.iter(f"{SVG_NS}clipPath")]
    huecos = [e for e in raiz.iter() if e.get("class") == "hueco-imagen"]
    assert len(zonas) == len(recortes) == len(huecos) == 5
    assert all(len(z) == 1 for z in zonas) and all(len(r) == 1 for r in recortes)
    for zona, hueco, recorte in zip(zonas, huecos, recortes):
        [forma] = [e for e in hueco.iter() if e.get("class") == "hueco-forma"]
        assert forma.get("data-radio")
        # La forma ENMARCA y no recorta: el borde y el recorte son el mismo rectángulo redondeado de la foto (nunca se
        # cortan sus puntas) y el adorno es la silueta de la composición (rombo/hexágono) que la rodea.
        geometria = ("d", "x", "y", "width", "height", "rx", "cx", "cy", "r")
        borde, corte = (tuple((e.tag, *(e.get(a) for a in geometria))) for e in (forma, recorte[0]))
        assert borde == corte and forma.tag == f"{SVG_NS}rect"
        assert zona[0].tag == f"{SVG_NS}path" and zona[0].get("data-composicion") == ident


def test_la_foto_entra_entera_dentro_de_la_caja_del_marco():
    """El rectángulo de la foto queda dentro de la caja del rombo/hexágono, para que el marco asome alrededor."""
    import re
    raiz = svg_de("a")
    zonas = [e for e in raiz.iter() if e.get("class") == "zona-foto"]
    huecos = [e for e in raiz.iter() if e.get("class") == "hueco-imagen"]
    for zona, hueco in zip(zonas, huecos):
        nums = [float(v) for v in re.findall(r"[\d.]+", zona[0].get("d"))]
        xs, ys = nums[0::2], nums[1::2]
        [img] = [e for e in hueco.iter() if e.tag == f"{SVG_NS}image"]
        x, y, w, h = (float(img.get(a)) for a in ("x", "y", "width", "height"))
        assert min(xs) < x and x + w < max(xs) and min(ys) < y and y + h < max(ys)


def test_textos_y_fotos_no_cambian_entre_composiciones():
    assert sin_siluetas(svg_de("a")) == sin_siluetas(svg_de("b"))


def test_en_automatico_la_paleta_es_la_original_y_la_composicion_se_sigue_sorteando():
    combinaciones = {
        (elegir_variante(FICHA, f"run_{i}").id, elegir_composicion(FICHA, f"run_{i}").id) for i in range(200)
    }
    assert combinaciones == {(FICHA["variantes"][0]["id"], c) for c in IDS}


def test_forzada_se_respeta_y_una_desconocida_falla_a_la_vista():
    assert elegir_composicion(FICHA, "run_1", "b").id == "b"
    with pytest.raises(ValueError, match="composición «z»"):
        elegir_composicion(FICHA, "run_1", "z")


@pytest.mark.parametrize("ident", IDS)
def test_el_relleno_emite_la_composicion_en_un_evento_valido(ident, monkeypatch):
    monkeypatch.setattr(config, "COMPOSICION_PLANTILLA", ident)
    entrada = {
        "fuente": {"tipo": "documento", "referencia": "guia.md", "idioma_salida": "es",
                   "atribucion": "Autora de Prueba", "licencia": "CC BY 4.0"},
        "destino": {"red": "instagram", "formato": "carrusel_1080x1350"},
    }
    resolucion = Resolucion(ficha=FICHA, plantilla_id=FICHA["id"], modo_plantilla="fijo", num_slides=6)
    guion = construir_guion("run_prueba_0001", entrada, resolucion, "#112233")
    [plantilla] = [p for p in guion if p["tipo"] == "plantilla_elegida"]
    assert plantilla["payload"]["composicion"] == ident
    assert "Composición:" in plantilla["payload"]["motivo"]
    evento = {"version": "0.1", "run_id": "run_prueba_0001", "seq": 1, "timestamp": "2026-11-26T12:00:00.000+00:00",
              "origen": "grabado", **plantilla}
    assert comprobar_evento(evento) == []
