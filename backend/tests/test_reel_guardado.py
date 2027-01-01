"""RV5 · El Reel que armó la persona se guarda con la pieza y vuelve al abrirla, sin otro guion del Director."""
import asyncio
import json
from types import SimpleNamespace

import pytest

from app.runs.ajustes import AjusteInvalido
from app.video import reel_guardado as rg
from app.video.render import nombre_mp4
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


def test_sin_aprobar_no_se_guarda():
    with pytest.raises(AjusteInvalido) as e:
        rg.validar_reel_armado({"guion": _guion()}, _pieza(estado="rechazada"))
    assert e.value.codigo == 409


def _reel_solo(**kw):
    e = _ejecucion({"estilo": "zine", "musica": {"pista": PISTA}}, **kw)
    e.ajustes, e.guion_reel = {}, _guion("zine")
    return e


def test_reel_solo_abre_con_el_que_se_aprobo_y_es_el_mismo_que_renderiza_el_servidor():
    e = _reel_solo()
    assert rg.dejar_armado(e) and not rg.dejar_armado(e)  # una sola vez
    armado = e.ajustes[rg.CLAVE]
    assert armado == {"guion": _guion("zine") | {"musica": {"pista": PISTA}}, "pista": PISTA}
    assert rg.validar_reel_armado(armado, e) == armado  # lo que la persona cambie después se guarda igual
    # El navegador devuelve «4» por «4.0»: la huella es la misma y el MP4 ya hecho se baja al instante.
    de_vuelta = json.loads(json.dumps(armado["guion"]).replace("4.0", "4"))
    con_decimales = {**de_vuelta, "escenas": [{**x, "segundos": float(x["segundos"])} for x in de_vuelta["escenas"]]}
    assert nombre_mp4("run_r", de_vuelta) == nombre_mp4("run_r", con_decimales)


def test_sin_aprobar_sin_guion_o_con_otra_pieza_no_hay_nada_que_poner():
    sin_guion = _reel_solo()
    sin_guion.guion_reel = None
    for e in (_reel_solo(estado="rechazada"), sin_guion, _pieza()):
        assert not rg.dejar_armado(e) and e.ajustes == {}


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
