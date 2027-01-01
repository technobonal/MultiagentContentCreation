"""Cambiar las letras de un carrusel ya terminado: qué se acepta, el endpoint y que se guarde con el run."""
import asyncio
import json
from types import SimpleNamespace

import pytest

from app.runs import persistencia
from app.runs.ajustes import AjusteInvalido, validar_ajustes, validar_letra_reel
from app.runs.registro import _desde_guardado
from tests.test_rutas import ajustes, cliente_http, registro  # noqa: F401
from tests.test_rutas_aprobacion import hacer_entrada

OSCURO = "ig_carrusel_pasos_oscuro_6slides"
FICHAS = {OSCURO: {"efectos": [{"id": "neon"}, {"id": "aurora"}],
                   "variantes": [{"id": "medianoche", "reemplazos": {}}, {"id": "zafiro", "reemplazos": {"#111111": "#0000FF"}}]}}


def _eventos(final: str | None = "aprobada") -> list[dict]:
    eventos = [{"tipo": "plantilla_elegida", "payload": {"plantilla_id": OSCURO, "efecto": "lava"}}]
    if final:
        eventos.append({"tipo": "run_finalizada", "payload": {"estado_final": final}})
    return eventos


@pytest.mark.parametrize("efecto", ["neon", "ninguno"])
def test_un_carrusel_aprobado_cambia_a_un_efecto_de_su_diseno_o_a_ninguno(efecto):
    assert validar_ajustes({"efecto": efecto}, _eventos(), FICHAS) == {"efecto": efecto}


def test_la_paleta_se_guarda_con_sus_reemplazos_y_puede_ir_junto_al_efecto():
    assert validar_ajustes({"variante": "zafiro", "efecto": "neon"}, _eventos(), FICHAS) == {
        "efecto": "neon", "variante": {"id": "zafiro", "reemplazos": {"#111111": "#0000FF"}},
    }
    assert validar_ajustes({"variante": "medianoche"}, _eventos(), FICHAS) == {"variante": {"id": "medianoche", "reemplazos": {}}}


@pytest.mark.parametrize("final", [None, "rechazada", "requiere_humano"])
def test_sin_terminar_aprobado_no_se_cambia(final):
    with pytest.raises(AjusteInvalido) as e:
        validar_ajustes({"efecto": "neon"}, _eventos(final), FICHAS)
    assert e.value.codigo == 409


@pytest.mark.parametrize("cuerpo", [{"efecto": "galaxia"}, {"efecto": 3}, {"efecto": "neon", "otro": 1}, {}, [], "neon",
                                    {"variante": "atardecer"}, {"variante": None}])
def test_un_efecto_ajeno_al_diseno_o_un_cuerpo_raro_se_rechaza(cuerpo):
    with pytest.raises(AjusteInvalido) as e:
        validar_ajustes(cuerpo, _eventos(), FICHAS)
    assert e.value.codigo == 422


def test_los_ajustes_se_guardan_con_el_run_y_vuelven_al_recuperarlo():
    crudo = persistencia.serializar("r1", {}, "real", "terminada", None, _eventos(), {}, ajustes={"efecto": "neon"})
    assert json.loads(crudo)["ajustes"] == {"efecto": "neon"}
    datos = json.loads(crudo)
    assert _desde_guardado(datos).ajustes == {"efecto": "neon"}
    del datos["ajustes"]  # un run guardado antes de los ajustes
    assert _desde_guardado(datos).ajustes == {}


def test_el_endpoint_cambia_las_letras_y_las_devuelve(registro):  # noqa: F811
    async def escenario():
        ej = registro.crear(hacer_entrada(), SimpleNamespace(), "real")
        ej.eventos = _eventos()
        async with cliente_http() as c:
            assert (await c.get(f"/api/runs/{ej.run_id}/ajustes")).json() == {}
            r = await c.put(f"/api/runs/{ej.run_id}/ajustes", json={"efecto": "ninguno"})
            assert (r.status_code, r.json()) == (200, {"efecto": "ninguno"})
            assert (await c.get(f"/api/runs/{ej.run_id}/ajustes")).json() == {"efecto": "ninguno"}
            r = await c.put(f"/api/runs/{ej.run_id}/ajustes", json={"efecto": "no_existe"})
            assert r.status_code == 422 and r.json()["motivos"]
            ej.eventos = _eventos("rechazada")
            assert (await c.put(f"/api/runs/{ej.run_id}/ajustes", json={"efecto": "ninguno"})).status_code == 409
            assert (await c.get("/api/runs/no_existe/ajustes")).status_code == 404

    asyncio.run(escenario())


@pytest.mark.parametrize("letra", [{"efecto": "peluche", "efecto_en": ["titulo"]}, {"efecto": "ninguno"}, {"efecto_en": ["cifra"]}, {}])
def test_la_letra_del_reel_se_guarda_entera(letra):
    assert validar_letra_reel(letra, _eventos()) == letra


@pytest.mark.parametrize("letra", [{"efecto": "no_existe"}, {"efecto": None}, {"efecto_en": []}, {"efecto_en": ["pie"]},
                                   {"efecto_en": "titulo"}, {"efecto_en": ["cifra", "cifra"]}, {"estilo": "zine"}, [], None])
def test_una_letra_del_reel_que_no_existe_se_rechaza(letra):
    with pytest.raises(AjusteInvalido) as e:
        validar_letra_reel(letra, _eventos())
    assert e.value.codigo == 422


def test_la_letra_del_reel_no_se_guarda_sin_aprobar():
    with pytest.raises(AjusteInvalido) as e:
        validar_letra_reel({"efecto": "neon"}, _eventos("rechazada"))
    assert e.value.codigo == 409


def test_el_endpoint_guarda_la_letra_del_reel_sin_tocar_la_de_la_pieza(registro):  # noqa: F811
    async def escenario():
        ej = registro.crear(hacer_entrada(), SimpleNamespace(), "real")
        ej.eventos = _eventos()
        async with cliente_http() as c:
            ruta = f"/api/runs/{ej.run_id}/ajustes"
            await c.put(ruta, json={"efecto": "ninguno"})
            await c.put(ruta, json={"reel": {"efecto": "lava"}})
            r = await c.put(ruta, json={"reel": {"efecto_en": ["titulo"]}})
            assert (r.status_code, r.json()) == (200, {"efecto": "ninguno", "reel": {"efecto_en": ["titulo"]}})
            assert (await c.put(ruta, json={"reel": {"efecto": "x"}})).status_code == 422

    asyncio.run(escenario())
