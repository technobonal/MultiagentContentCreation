"""RM1 · El guion de video en el backend: misma validación que contracts/validate.py y el frontend."""

import json

import pytest

from app import config
from app.video.guion import cifras, validar_guion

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


def test_cifras_como_estan_escritas():
    # Los mismos casos que frontend/src/video/sincronia.test.ts.
    assert cifras("12.500 km, 2,050 pies, 1.250.000,5 y 4,5") == [12500, 2050, 1250000.5, 4.5]
    assert cifras("El 0,125 y el 0.500") == [0.125, 0.5]
    assert cifras("12 500 personas el 12.05.2024 a las 15.") == [15]


# --- Duración por tipo de pieza (2026-12-15) ---
from app.agentes.director_video import Candidato, construir_mensajes  # noqa: E402
from app.video.guion import DURACION_POR_PIEZA, SEGUNDOS_ESCENA_MAX, ajustar_duracion  # noqa: E402


def _escenas(*segundos):
    tipos = ["portada"] + ["frase"] * (len(segundos) - 2) + ["cierre"]
    return [{"tipo": t, "texto": f"t{i}", "segundos": s} for i, (t, s) in enumerate(zip(tipos, segundos))]


def test_rangos_por_pieza():
    assert DURACION_POR_PIEZA == {"reel": (10, 15), "carrusel": (15, 25), "poster": (7, 12)}


def test_si_sobra_quita_escenas_del_medio_desde_la_ultima_y_conserva_portada_y_cierre():
    r = ajustar_duracion(_escenas(2, 3, 3, 3, 3, 2.5), 7, 12)
    assert [e["texto"] for e in r] == ["t0", "t1", "t2", "t5"]
    assert sum(e["segundos"] for e in r) <= 12


def test_si_falta_estira_de_a_medio_segundo_sin_pasar_el_tope_por_escena():
    r = ajustar_duracion(_escenas(1.5, 2.5), 7, 12)
    assert sum(e["segundos"] for e in r) >= 7
    assert all(e["segundos"] <= SEGUNDOS_ESCENA_MAX and (e["segundos"] * 2).is_integer() for e in r)
    # Sin escenas suficientes no se estira de más: queda corto antes que lento.
    assert all(e["segundos"] == SEGUNDOS_ESCENA_MAX for e in ajustar_duracion(_escenas(2, 2, 2.5), 15, 25))


def test_no_modifica_la_lista_original():
    original = _escenas(2, 3, 3, 3, 3, 2.5)
    ajustar_duracion(original, 7, 12)
    assert len(original) == 6


def test_el_director_recibe_la_duracion_de_su_pieza():
    lista = [Candidato(id="T1", texto="Hola", slide=1, campo="titulo")]
    assert "entre 7 y 12 segundos" in construir_mensajes(lista, None, (), "poster")[1]["content"]
    assert "entre 15 y 25 segundos" in construir_mensajes(lista, None)[1]["content"]
