"""RV5 · El Reel que armó la persona se guarda con la pieza y vuelve al abrirla, sin otro guion del Director."""
import asyncio
from types import SimpleNamespace

import pytest

from app.runs.ajustes import AjusteInvalido
from app.video import reel_guardado as rg
from tests.test_reel_auto import PISTA, _ejecucion, _eventos, _guion
from tests.test_rutas import ajustes, cliente_http, registro  # noqa: F401
from tests.test_rutas_aprobacion import hacer_entrada

FOTO = {"src": "/api/runs/run_r/imagenes/reel-ab12", "alt": "Sala"}
ELECCION = {"origen": "mias", "porSlide": {"1": "sala.jpg"}, "sobrePdf": {}, "licencia": ""}


def _pieza(**kw):
    e = _ejecucion({"estilo": "zine", "principal": False}, **kw)
    e.obtener_imagen = lambda ref: (b"jpg", "image/jpeg") if ref == "reel-ab12" else None
    e.ajustes = {}
    return e


def _con_foto():
    g = _guion("zine")
    g["escenas"][0]["imagen"] = FOTO
    return g


def test_se_guarda_entero_y_con_la_firma_del_servidor():
    pedido = {"guion": _con_foto() | {"firma": {"usuario": "otra"}}, "pista": PISTA, "eleccion": ELECCION, "fotos": {"1": FOTO}}
    assert rg.validar_reel_armado(pedido, _pieza()) == {**pedido, "guion": _con_foto()}
    assert rg.validar_reel_armado({"guion": _guion()}, _pieza()) == {"guion": _guion(), "pista": None}


def _otro_texto():
    g = _guion()
    g["escenas"][0]["texto"] = "Algo que nadie aprobó"
    return g


@pytest.mark.parametrize("crudo", [
    None, {}, {"guion": "x"}, {"guion": _guion(), "otro": 1}, {"guion": {"estilo": "zine"}}, {"guion": _otro_texto()},
    {"guion": _guion(), "pista": "no_existe"}, {"guion": _guion(), "pista": ["x"]},
    {"guion": _guion(), "eleccion": ELECCION | {"origen": "web"}}, {"guion": _guion(), "eleccion": ELECCION | {"porSlide": {"99": "a.jpg"}}},
    {"guion": _guion(), "fotos": {"1": {"src": "/api/runs/run_ajeno/imagenes/reel-ab12", "alt": ""}}},
    {"guion": _guion(), "fotos": {"1": {"src": "/api/runs/run_r/imagenes/reel-borrada", "alt": ""}}},
])
def test_lo_que_no_vale_no_se_guarda(crudo):
    with pytest.raises(AjusteInvalido) as e:
        rg.validar_reel_armado(crudo, _pieza())
    assert e.value.codigo == 422 and e.value.motivos


def test_sin_aprobar_o_con_reel_solo_no_se_guarda():
    for pieza in (_pieza(estado="rechazada"), _ejecucion({"estilo": "zine"})):
        with pytest.raises(AjusteInvalido) as e:
            rg.validar_reel_armado({"guion": _guion()}, pieza)
        assert e.value.codigo == 409


def test_las_fotos_del_reel_guardado_no_se_borran_al_preparar_otras():
    pieza = _pieza()
    assert rg.fotos_en_uso(pieza) == set()
    pieza.ajustes = {rg.CLAVE: {"guion": _con_foto(), "fotos": {"2": {"src": "/api/runs/run_r/imagenes/reel-cd34", "alt": ""}}}}
    assert rg.fotos_en_uso(pieza) == {"reel-ab12", "reel-cd34"}


def test_el_endpoint_lo_guarda_y_corregir_un_texto_lo_olvida(registro):  # noqa: F811
    async def escenario():
        ej = registro.crear(hacer_entrada(), SimpleNamespace(), "real")
        ej.eventos = [{"tipo": "plantilla_elegida", "payload": {"plantilla_id": "ig_carrusel_pasos_oscuro_6slides"}}, *_eventos()]
        async with cliente_http() as c:
            ruta = f"/api/runs/{ej.run_id}/ajustes"
            await c.put(ruta, json={"reel": {"efecto": "lava"}})
            r = await c.put(ruta, json={"reel_armado": {"guion": _guion()}})
            assert (r.status_code, r.json()["reel_armado"]["guion"], r.json()["reel"]) == (200, _guion(), {"efecto": "lava"})
            assert (await c.get(ruta)).json()["reel_armado"]["guion"]["estilo"] == "tipografia_cinetica"
            assert (await c.put(ruta, json={"reel_armado": {"guion": _otro_texto()}})).status_code == 422
            assert "reel_armado" in ej.ajustes  # un pedido malo no pisa el guardado
            r = await c.put(ruta, json={"textos": [{"slide": 1, "campo": "titulo", "texto": "Los eventos de Scrum"}]})
            assert r.status_code == 200 and "reel_armado" not in r.json()

    asyncio.run(escenario())
