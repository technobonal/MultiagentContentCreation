"""Reel solo (PO1-c5, c5-8a): UN Director del Reel, revisor por código, sin la línea del carrusel."""

import asyncio
import json
from pathlib import Path

import pytest

from app import config
from app.video import reel_auto

from app.resolution import cargar_fichas, resolver
from app.runs.orquestador_real import Agentes, ejecutar_run_real
from app.runs.registro import Ejecucion
from app.video.guion import validar_guion
from app.video.reel_auto import guion_del_reel
from app.runs.aprobacion import textos_vigentes
from app.runs.semaforo import informe as semaforo
from tests.test_director_reel import FUENTE, ROLES, TEXTO, ClienteFalso, _respuesta

ENTRADA = json.loads(
    (Path(__file__).resolve().parents[2] / "contracts" / "input" / "examples" / "valido_reel_principal_musica_del_director.json")
    .read_text(encoding="utf-8")
)
ENTRADA.pop("$comment", None)


def _correr(respuesta: str, al_pedir=None):
    resolucion, motivos = resolver(ENTRADA, cargar_fichas())
    assert motivos == []
    cliente = ClienteFalso([respuesta, respuesta])  # con rojos, el Director recibe una corrección (que no mejora)

    async def dormir(_):
        return None

    async def principal():
        ejecucion = Ejecucion("run_reel1", ENTRADA, resolucion, "real")
        ejecucion.al_pedir_aprobacion = al_pedir
        # Todo evento pasa por el validador del contrato al emitirse: si uno no cumpliera, el run quedaría FALLIDO.
        await ejecutar_run_real(ejecucion, FUENTE, cliente, {}, Agentes(dormir=dormir), esperar_aprobacion=False)
        return ejecucion

    return asyncio.run(principal()), cliente


def _de(ejecucion, tipo):
    return [e for e in ejecucion.eventos if e["tipo"] == tipo]


def test_reel_fiel_una_sola_llamada_y_sin_la_linea_del_carrusel():
    e, cliente = _correr(_respuesta())
    assert e.fallo is None and len(cliente.llamadas) == 1
    tipos = [x["tipo"] for x in e.eventos]
    assert tipos[:2] == ["run_iniciada", "fuente_indexada"] and tipos[-2:] == ["aprobacion_solicitada", "run_finalizada"]
    # Nada del carrusel: ni brief, ni plantilla, ni fondos, ni ciclo de corrección.
    assert not {"brief_emitido", "plantilla_elegida", "colocar_fondo", "colocar_imagen", "corregir"} & set(tipos)
    inicio = e.eventos[0]["payload"]
    assert inicio["pieza"] == "reel" and inicio["reel"] == "principal" and inicio["plataforma"] == "multiplataforma"
    assert [x["payload"]["rol"] for x in _de(e, "nota_director")] == ROLES
    # Cada escena viaja con su número en `slide`: portada = titulo, dato/frase = cuerpo, cierre = cta.
    escritas = [(x["slide"], x["payload"]["campo"]) for x in _de(e, "escribir_texto")]
    assert escritas == [(1, "titulo"), (2, "cuerpo"), (3, "cuerpo"), (4, "cta")]
    verifs = _de(e, "verificacion_fidelidad")
    assert [(v["slide"], v["payload"]["veredicto"]) for v in verifs] == [(2, "respaldada"), (3, "respaldada")]
    cita = verifs[0]["payload"]["cita"]
    assert TEXTO[cita["inicio"]:cita["fin"]] == cita["fragmento"]
    assert e.eventos[-1]["payload"]["estado_final"] == "aprobada"
    assert validar_guion(e.guion_reel) == [] and e.guion_reel["estilo"] == ENTRADA["video"]["estilo"]
    # El semáforo: la portada y el cierre no son afirmaciones (como en el póster): todo verde, con visto bueno.
    datos = semaforo(e.eventos)
    assert datos["visto_bueno"] and {s["color"] for s in datos["slides"]} == {"verde"}


def test_una_cifra_que_la_cita_no_trae_abre_hallazgo_y_pide_una_persona():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[2] = {"tipo": "dato", "texto": "La Review dura 4 horas", "destacar": "4 horas", "numero": 4, "unidad": "h",
                  "cita": "dura como máximo cuatro horas"}
    e, _ = _correr(_respuesta(escenas))
    abiertos = _de(e, "hallazgo_abierto")
    assert [(h["slide"], h["payload"]["gravedad"]) for h in abiertos] == [(3, "mayor")]
    assert e.eventos[-1]["payload"]["estado_final"] != "aprobada"


def test_el_reel_automatico_usa_el_guion_del_director_con_las_ediciones():
    e, _ = _correr(_respuesta())
    textos = textos_vigentes(e.eventos)
    assert guion_del_reel(e, textos) == e.guion_reel
    textos[(3, "cuerpo")] = "Scrum vive del empirismo"  # la persona editó la escena 3
    editado = guion_del_reel(e, textos)
    assert editado["escenas"][2]["texto"] == "Scrum vive del empirismo" and "destacar" in editado["escenas"][2]
    textos[(2, "cuerpo")] = "El Daily es corto"  # el dato se quedó sin cifra: pasa a frase y sigue válido
    assert guion_del_reel(e, textos)["escenas"][1]["tipo"] == "frase"
    e.guion_reel = None  # tras un reinicio: lo arma el Director del video
    assert guion_del_reel(e, textos) is None


# c5-8c · El MP4 se renderiza apenas se pide la aprobación; al aprobar se adopta, se cancela si editó o rechazó.
class _Tarea:
    def __init__(self, corutina):
        self.corutina, self.cancelada = corutina, False

    def cancel(self):
        self.cancelada = True
        self.corutina.close()


class _Render:
    def __init__(self):
        self.guiones = []

    async def __call__(self, guion, salida, al_progreso):
        self.guiones.append(guion)
        salida.write_bytes(b"mp4")
        return []


@pytest.fixture
def _videos(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "VIDEOS_DIR", tmp_path)
    reel_auto._reels.clear()
    reel_auto._previas.clear()
    yield
    reel_auto._reels.clear()
    reel_auto._previas.clear()


def test_el_aviso_se_dispara_una_vez_al_pedir_la_aprobacion():
    avisos = []
    _correr(_respuesta(), al_pedir=lambda: avisos.append("aviso"))
    assert avisos == ["aviso"]


def test_aprobado_sin_cambios_adopta_el_render_previo(_videos):
    e, _ = _correr(_respuesta())
    render, tareas = _Render(), []
    previa = reel_auto.lanzar_previa(e, object(), lambda c: tareas.append(c) or c, render=render)
    assert previa is not None and reel_auto.lanzar_previa(e, object(), tareas.append) is None  # una sola
    otras = []
    assert reel_auto.lanzar_reel(e, object(), otras.append) is previa and otras == []
    asyncio.run(tareas[0])
    assert previa.estado == "listo" and len(render.guiones) == 1 and render.guiones[0]["escenas"][0]["texto"]


def test_si_edito_una_escena_el_render_previo_se_cancela_y_se_hace_lo_aprobado(_videos):
    e, _ = _correr(_respuesta())
    tareas: list[_Tarea] = []
    reel_auto.lanzar_previa(e, object(), lambda c: tareas.append(_Tarea(c)) or tareas[-1])
    e.eventos.append({"tipo": "editada", "slide": 3, "payload": {"campo": "cuerpo", "texto_despues": "Scrum vive del empirismo"}})
    nuevas = []
    estado = reel_auto.lanzar_reel(e, object(), nuevas.append, render=_Render())
    assert tareas[0].cancelada and len(nuevas) == 1 and estado.estado == "guion"
    nuevas[0].close()


def test_si_rechaza_el_render_previo_se_cancela(_videos):
    e, _ = _correr(_respuesta())
    tareas: list[_Tarea] = []
    reel_auto.lanzar_previa(e, object(), lambda c: tareas.append(_Tarea(c)) or tareas[-1])
    e.eventos[-1]["payload"]["estado_final"] = "rechazada"
    assert reel_auto.lanzar_reel(e, object(), lambda c: c.close()) is None and tareas[0].cancelada


# c5-8f · Fotos propias en el Reel: una por escena (portada, 2 y 3), nunca en el cierre, dentro del guion del MP4.
def test_las_fotos_van_a_su_escena_y_al_guion_y_el_cierre_no_lleva(monkeypatch):
    from types import SimpleNamespace

    from app.runs import orquestador_reel

    foto = SimpleNamespace(datos=b"\xff\xd8jpg", mime="image/jpeg", texto_alternativo="Foto propia: equipo",
                           licencia="Fotos propias del autor")
    monkeypatch.setattr(orquestador_reel, "fotos_del_reel", lambda ejecucion: {1: foto, 3: foto, 4: foto})
    e, _ = _correr(_respuesta())
    colocadas = [(x["slide"], x["payload"]["referencia"]) for x in _de(e, "colocar_imagen")]
    assert colocadas == [(1, "foto-1"), (3, "foto-3")]  # la 4 es el cierre: no lleva foto
    escenas = e.guion_reel["escenas"]
    assert escenas[0]["imagen"] == {"src": "/api/runs/run_reel1/imagenes/foto-1", "alt": "Foto propia: equipo"}
    assert "imagen" not in escenas[1] and "imagen" in escenas[2] and "imagen" not in escenas[3]
    assert validar_guion(e.guion_reel) == [] and e.obtener_imagen("foto-3") == (b"\xff\xd8jpg", "image/jpeg")
    assert e.fallo is None


def test_sin_fotos_el_reel_sale_igual():
    e, _ = _correr(_respuesta())
    assert _de(e, "colocar_imagen") == [] and all("imagen" not in x for x in e.guion_reel["escenas"])


def test_la_cita_traducida_viaja_para_mostrarse_y_la_literal_sigue_siendo_la_prueba():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[1]["cita_traducida"] = "um evento de 15 minutos"
    escenas[2]["cita_traducida"] = "Scrum se baseia em 3 pilares"  # agrega una cifra: se descarta
    e, _ = _correr(_respuesta(escenas))
    con, sin = (v["payload"] for v in _de(e, "verificacion_fidelidad"))
    assert e.fallo is None and con["cita_traducida"] == "um evento de 15 minutos"
    assert con["cita"]["fragmento"] == "un evento de 15 minutos"
    assert "cita_traducida" not in sin


# RV3f · Fotos del PDF en el Reel: con permiso, llenan las escenas sin foto propia; la de la página de la cita, primero.
def _elegidas(por_pagina, escenas=5):
    from app.agentes.foto_de_fuente import FotoPreparada, FotosElegidas, Hueco

    f = FotosElegidas()
    f.huecos = [Hueco(n, f"foto_{n}", 720, 1280) for n in range(1, escenas + 1)]
    f.imagenes = [f"sha{p}" for p in por_pagina]
    f.opciones = {(n, f"sha{p}"): (0.7, 900, FotoPreparada(b"p%d" % p, "image/jpeg", p, f"Imagen de la página {p}"))
                  for n in range(escenas) for p in por_pagina}
    return f


def test_las_fotos_del_pdf_llenan_las_escenas_libres_y_siguen_a_la_cita():
    from types import SimpleNamespace

    from app.runs.orquestador_reel import sumar_fotos_del_pdf

    escenas = [{"tipo": "portada"}, {"tipo": "dato"}, {"tipo": "frase"}, {"tipo": "cierre"}]
    r = SimpleNamespace(guion={"escenas": escenas}, citas={2: SimpleNamespace(inicio=70), 3: SimpleNamespace(inicio=20)})
    fuente = SimpleNamespace(pagina_de=lambda inicio: inicio // 10)
    propia = SimpleNamespace(datos=b"mia")
    fotos = sumar_fotos_del_pdf({1: propia}, _elegidas([1, 2, 7]), r, fuente, "Fotos propias")
    assert fotos[1] is propia and fotos[2].datos == b"p7" and fotos[3].datos == b"p2"
    assert set(fotos) == {1, 2, 3} and fotos[2].licencia == "Fotos propias"  # el cierre no lleva
    assert sumar_fotos_del_pdf({}, {}, r, fuente, "") == {}


@pytest.mark.parametrize("licencia, esperadas", [("Fotos con permiso", [1, 2, 3]), (None, [])])
def test_el_reel_usa_las_fotos_del_pdf_solo_con_permiso(monkeypatch, licencia, esperadas):
    from app.runs import orquestador_reel

    monkeypatch.setattr(config, "FOTOS_LICENCIA", "")
    monkeypatch.setattr(orquestador_reel, "fotos_del_reel", lambda ejecucion: {})
    entrada = json.loads(json.dumps(ENTRADA))
    if licencia:
        entrada["fuente"]["licencia_fotos"] = licencia

    async def preparar(fuente, huecos, **kw):
        return _elegidas([1, 2, 3, 4])

    resolucion, _ = resolver(entrada, cargar_fichas())

    async def principal():
        e = Ejecucion("run_reel2", entrada, resolucion, "real")
        await ejecutar_run_real(e, FUENTE, ClienteFalso([_respuesta()]), {}, Agentes(preparar_fotos=preparar),
                                esperar_aprobacion=False)
        return e

    e = asyncio.run(principal())
    assert e.fallo is None and [x["slide"] for x in _de(e, "colocar_imagen")] == esperadas
    assert all(x["payload"]["licencia"] == licencia for x in _de(e, "colocar_imagen"))
    assert [i for i, x in enumerate(e.guion_reel["escenas"], start=1) if "imagen" in x] == esperadas
