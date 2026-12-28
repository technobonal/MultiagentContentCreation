"""E3 · La portada de una pieza para «Mis piezas»: qué trae, de quién es y que no carga el run entero."""
import asyncio

import pytest

from app.almacen.local import AlmacenLocal
from app.runs import persistencia, portada
from tests.test_rutas import ajustes, cliente_http, registro  # noqa: F401

EVENTOS = [
    {"tipo": "run_iniciada", "payload": {"pieza": "poster"}},
    {"tipo": "brief_emitido", "payload": {}},
    {"tipo": "plantilla_elegida", "payload": {"plantilla_id": "p"}},
    {"tipo": "colocar_fondo", "slide": 1, "payload": {}},
    {"tipo": "colocar_fondo", "slide": 2, "payload": {}},
    {"tipo": "colocar_imagen", "slide": 1, "payload": {"campo": "imagen", "referencia": "f.png"}},
    {"tipo": "colocar_imagen", "slide": 2, "payload": {"campo": "imagen", "referencia": "g.png"}},
    {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "titulo", "texto": "Hola"}},
    {"tipo": "escribir_texto", "slide": 2, "payload": {"campo": "titulo", "texto": "Dos"}},
    {"tipo": "verificacion_fidelidad", "slide": 1, "payload": {}},
]


@pytest.fixture(autouse=True)
def _sin_memoria():
    portada._memoria.clear()
    yield
    portada._memoria.clear()


def _guardar(almacen, run_id="run_abc12345", dueno="local", estado="terminada", **mas):
    crudo = persistencia.serializar(run_id, {"destino": {"publicacion": "tips"}}, "real", estado, None, EVENTOS,
                                    {"f.png": "image/png"}, dueno=dueno, **mas)
    persistencia.guardar(almacen, run_id, crudo, {"f.png": (b"foto", "image/png")})


def test_trae_solo_lo_que_dibuja_el_primer_slide_y_todos_los_textos():
    p = portada.armar({"destino": {"publicacion": "tips"}}, EVENTOS, {})
    assert (p["pieza"], p["titulo"], p["publicacion"]) == ("poster", "Hola", "tips")
    assert [(e["tipo"], e.get("slide")) for e in p["eventos"]] == [
        ("run_iniciada", None), ("plantilla_elegida", None), ("colocar_fondo", 1), ("colocar_imagen", 1),
        ("escribir_texto", 1), ("escribir_texto", 2)]


def test_el_titulo_corregido_despues_de_aprobar_manda():
    textos = [{"slide": 1, "campo": "titulo", "texto": "Corregido"}]
    assert portada.armar({}, EVENTOS, {"textos": textos})["titulo"] == "Corregido"


def test_la_ruta_no_trae_el_run_a_la_memoria_ni_sus_otras_fotos(registro, tmp_path):  # noqa: F811
    registro.almacen = AlmacenLocal(tmp_path)
    _guardar(registro.almacen)

    async def pedir():
        async with cliente_http() as c:
            return [await c.get(f"/api/runs/run_abc12345/{r}") for r in ("portada", "imagenes/f.png", "imagenes/no.png")]

    pieza, foto, falta = asyncio.run(pedir())
    assert pieza.status_code == 200 and pieza.json()["titulo"] == "Hola"
    assert (foto.status_code, foto.content, foto.headers["content-type"]) == (200, b"foto", "image/png")
    assert falta.status_code == 404
    assert registro.en_memoria() == []


def test_la_de_otra_persona_o_una_que_no_existe_responden_404(registro, tmp_path, monkeypatch):  # noqa: F811
    from app.api import rutas
    registro.almacen = AlmacenLocal(tmp_path)
    _guardar(registro.almacen, dueno="otra")
    monkeypatch.setattr(rutas, "puede_ver", lambda dueno, usuario: dueno == "local")

    async def pedir():
        async with cliente_http() as c:
            return [(await c.get(f"/api/runs/{r}")).status_code
                    for r in ("run_abc12345/portada", "run_abc12345/imagenes/f.png", "run_nada0000/portada")]

    assert asyncio.run(pedir()) == [404, 404, 404]


def test_solo_recuerda_las_terminadas_y_olvida_al_retocar_o_borrar_la_cuenta(tmp_path):
    almacen = AlmacenLocal(tmp_path)
    _guardar(almacen, "run_abierta1", estado="en_curso")
    _guardar(almacen, "run_cerrada1", dueno="ana")
    _guardar(almacen, "run_cerrada2")
    for r in ("run_abierta1", "run_cerrada1", "run_cerrada2"):
        assert portada.leer_guardada(almacen, r)
    assert set(portada._memoria) == {"run_cerrada1", "run_cerrada2"}
    portada.olvidar("run_cerrada2")
    portada.olvidar_de("ana")
    assert not portada._memoria
