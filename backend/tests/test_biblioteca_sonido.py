"""S2 · La biblioteca de sonido está completa: cada pista y cada efecto tiene su archivo, su licencia (CC0 o CC BY con crédito) con prueba
y (la música) golpes medidos que sirven para sincronizar el video con precisión de un cuadro."""
import json
import statistics
from pathlib import Path

import pytest

SONIDO = Path(__file__).resolve().parents[2] / "video" / "public" / "sonido"
CUADRO = 1 / 30


def _cargar(nombre):
    return json.loads((SONIDO / nombre).read_text(encoding="utf-8"))


# Solo licencias que permiten uso comercial y obras derivadas (nunca NonCommercial ni NoDerivatives).
LICENCIAS = {
    "CC0-1.0": ("https://creativecommons.org/publicdomain/zero/1.0/", "CC0 1.0 Universal"),
    "CC-BY-4.0": ("https://creativecommons.org/licenses/by/4.0/", "Attribution 4.0 International"),
    "CC-BY-3.0": ("https://creativecommons.org/licenses/by/3.0/", "Attribution 3.0 International"),
    "CC-BY-2.0-FR": ("https://creativecommons.org/licenses/by/2.0/fr/", "Attribution 2.0 France"),
}


def _licencia_ok(lic):
    url, frase = LICENCIAS[lic["licencia"]]
    assert lic["licencia_url"] == url
    assert lic["pagina"].startswith("https://") and lic["prueba_licencia"] and lic["verificada"]
    assert len(lic["sha256_original"]) == 64


@pytest.mark.parametrize("pista", _cargar("musica.json"), ids=lambda p: p["id"])
def test_pista_con_licencia_archivo_y_golpes_regulares(pista):
    _licencia_ok(pista["licencia"])
    assert LICENCIAS[pista["licencia"]["licencia"]][1] in pista["licencia"]["prueba_licencia"]
    # CC BY exige crédito: título y autor, que el video muestra en el cierre. CC0 no lo lleva.
    if pista["licencia"]["licencia"] == "CC0-1.0":
        assert "credito" not in pista
    else:
        assert pista["titulo"] in pista["credito"] and pista["autor"] in pista["credito"] and "CC BY" in pista["credito"]
    assert (SONIDO.parent / pista["archivo"]).is_file()
    golpes = pista["golpes"]
    assert golpes == sorted(golpes) and len(golpes) >= 40
    intervalos = [b - a for a, b in zip(golpes, golpes[1:])]
    assert statistics.pstdev(intervalos) < CUADRO  # pulso estable: el corte cae a menos de 1 cuadro del golpe
    assert set(pista["compases"]) <= set(golpes)
    assert 50 <= pista["duracion"] <= 61


def test_efectos_con_licencia_y_cortos():
    efectos = _cargar("efectos.json")
    assert {e["id"] for e in efectos} >= {"palabra", "golpe", "cierre"}
    for efecto in efectos:
        _licencia_ok(efecto["licencia"])
        assert efecto["licencia"]["licencia"] == "CC0-1.0"
        assert (SONIDO.parent / efecto["archivo"]).is_file()
        assert efecto["duracion"] < 1.0  # un efecto acompaña, no tapa


def test_ids_unicos():
    ids = [p["id"] for p in _cargar("musica.json")] + [e["id"] for e in _cargar("efectos.json")]
    assert len(ids) == len(set(ids))
