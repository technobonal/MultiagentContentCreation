"""Cada template.svg del catálogo es XML bien formado: el navegador rechaza un SVG con, por ejemplo, un atributo repetido
y el lienzo no dibuja nada."""
from pathlib import Path
from xml.etree import ElementTree

import pytest

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
SVGS = sorted(CATALOGO.glob("*/template.svg"))


def test_el_catalogo_tiene_plantillas():
    assert SVGS


@pytest.mark.parametrize("svg", SVGS, ids=lambda s: s.parent.name)
def test_el_svg_es_xml_bien_formado(svg: Path):
    ElementTree.fromstring(svg.read_bytes())
