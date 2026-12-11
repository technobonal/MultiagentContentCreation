"""RM1 · El guion de video en el backend: misma validación que contracts/validate.py y el frontend."""

import json

import pytest

from app import config
from app.video.guion import numero_escrito, validar_guion

EJEMPLOS = sorted((config.CONTRATOS_DIR / "video" / "examples").glob("*.json"))


def _cargar(ruta):
    dato = json.loads(ruta.read_text(encoding="utf-8"))
    dato.pop("$comment", None)
    return dato


@pytest.mark.parametrize("ruta", EJEMPLOS, ids=lambda r: r.name)
def test_paridad_con_los_ejemplos_del_contrato(ruta):
    errores = validar_guion(_cargar(ruta))
    if ruta.name.startswith("valido_"):
        assert errores == []
    else:
        assert errores, f"{ruta.name} debía ser rechazado"


def test_hay_ejemplos_validos_e_invalidos():
    nombres = [r.name for r in EJEMPLOS]
    assert any(n.startswith("valido_") for n in nombres) and any(n.startswith("invalido_") for n in nombres)


def test_numero_escrito():
    assert numero_escrito(15) == ["15"] and numero_escrito(2.5) == ["2.5", "2,5"]
