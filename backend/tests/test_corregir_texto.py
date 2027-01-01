"""«Corregir texto» en una pieza ya aprobada: qué se acepta, cómo se guarda y que el Reel use el texto corregido."""
import asyncio
from types import SimpleNamespace

import pytest

from app.runs.ajustes import AjusteInvalido, textos_finales, validar_textos
from app.video import reel_auto
from tests.test_rutas import ajustes, cliente_http, registro  # noqa: F401
from tests.test_rutas_aprobacion import FICHA, hacer_entrada


def _eventos(final: str | None = "aprobada") -> list[dict]:
    eventos = [
        {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "titulo", "texto": "Desde el distrito"}},
        {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "cuerpo", "texto": "A 15 minutos."}},
    ]
    if final:
        eventos.append({"tipo": "run_finalizada", "payload": {"estado_final": final}})
    return eventos


def _c(texto, campo="titulo", slide=1):
    return {"slide": slide, "campo": campo, "texto": texto}


def test_las_correcciones_se_suman_y_la_ultima_manda():
    una = validar_textos([_c("  Desde el Mall ")], _eventos(), FICHA)
    assert una == [_c("Desde el Mall")]
    dos = validar_textos([_c("A 20 minutos.", "cuerpo")], _eventos(), FICHA, una)
    assert dos == [_c("A 20 minutos.", "cuerpo"), _c("Desde el Mall")]
    assert validar_textos([_c("Otro")], _eventos(), FICHA, dos)[1] == _c("Otro")


def test_volver_al_texto_original_quita_la_correccion():
    assert validar_textos([_c("Desde el distrito")], _eventos(), FICHA, [_c("Desde el Mall")]) == []


@pytest.mark.parametrize("final", [None, "rechazada", "requiere_humano"])
def test_solo_en_una_pieza_aprobada(final):
    with pytest.raises(AjusteInvalido) as e:
        validar_textos([_c("Nuevo")], _eventos(final), FICHA)
    assert e.value.codigo == 409


@pytest.mark.parametrize("crudos", [
    [], None, "x", ["x"], [_c("")], [_c("x" * 200)], [_c("Hola", "sello_revision")], [_c("Hola", slide=9)], [_c("a"), _c("b")],
])
def test_un_pedido_que_no_vale_se_rechaza(crudos):
    with pytest.raises(AjusteInvalido) as e:
        validar_textos(crudos, _eventos(), FICHA)
    assert e.value.codigo == 422 and e.value.motivos


def test_los_textos_finales_llevan_la_correccion_y_sin_ajustes_quedan_los_aprobados():
    ej = SimpleNamespace(eventos=_eventos(), ajustes={"textos": [_c("Desde el Mall")]})
    assert textos_finales(ej) == {(1, "titulo"): "Desde el Mall", (1, "cuerpo"): "A 15 minutos."}
    assert textos_finales(SimpleNamespace(eventos=_eventos()))[(1, "titulo")] == "Desde el distrito"


def test_el_endpoint_guarda_sin_tocar_los_eventos_y_suelta_el_reel_viejo(registro, monkeypatch):  # noqa: F811
    async def escenario():
        ej = registro.crear(hacer_entrada(), SimpleNamespace(ficha=FICHA), "real")
        ej.eventos, ej.ajustes = _eventos(), {"efecto": "neon"}
        url = f"/api/runs/{ej.run_id}/ajustes"
        monkeypatch.setitem(reel_auto._reels, ej.run_id, object())
        async with cliente_http() as c:
            r = await c.put(url, json={"textos": [_c("Desde el distrito")]})  # sin cambio real: el Reel sigue valiendo
            assert r.json()["textos"] == [] and ej.run_id in reel_auto._reels
            r = await c.put(url, json={"textos": [_c("Desde el Mall")]})
            assert (r.status_code, r.json()) == (200, {"efecto": "neon", "textos": [_c("Desde el Mall")]})
            assert ej.eventos == _eventos() and ej.run_id not in reel_auto._reels
            r = await c.put(url, json={"textos": [_c("")]})
            assert r.status_code == 422 and r.json()["motivos"]
            assert ej.ajustes["textos"] == [_c("Desde el Mall")]

    asyncio.run(escenario())


def test_las_escenas_de_un_reel_solo_tambien_se_corrigen_con_su_propio_limite(registro):  # noqa: F811
    def escena(slide, campo, texto):
        return {"tipo": "escribir_texto", "slide": slide, "payload": {"campo": campo, "texto": texto}}

    async def escenario():
        ej = registro.crear(hacer_entrada(), SimpleNamespace(), "real")
        ej.entrada["video"] = {"estilo": "zine", "principal": True}
        ej.eventos = [escena(1, "titulo", "Scrum"), escena(2, "cuerpo", "Dura 15 min"), escena(3, "cta", "Guárdalo"),
                      {"tipo": "run_finalizada", "slide": None, "payload": {"estado_final": "aprobada"}}]
        url = f"/api/runs/{ej.run_id}/ajustes"
        async with cliente_http() as c:
            nuevo = {"slide": 2, "campo": "cuerpo", "texto": "El Daily dura 15 minutos"}
            r = await c.put(url, json={"textos": [nuevo]})
            assert (r.status_code, r.json()["textos"]) == (200, [nuevo])
            for malo in ({"slide": 3, "campo": "cta", "texto": "x" * 81}, {"slide": 9, "campo": "cuerpo", "texto": "x"}):
                assert (await c.put(url, json={"textos": [malo]})).status_code == 422

    asyncio.run(escenario())
