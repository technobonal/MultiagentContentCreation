"""PO1-c5 (c5-2) · El Reel pedido en el formulario se hace solo al aprobar: guion del Director → MP4."""

import asyncio
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import config
from app.agentes.comun import AgenteError
from app.api.rutas import obtener_contexto
from app.main import app
from app.runs.registro import obtener_registro_runs
from app.video import reel_auto
from app.video.guion import pistas_de_la_biblioteca
from app.video.render import nombre_mp4

PISTA, DEL_DIRECTOR = sorted(pistas_de_la_biblioteca())[:2]


def _eventos(estado="aprobada"):
    return [
        {"tipo": "run_iniciada", "slide": None, "payload": {"idioma_salida": "es", "fuente": {"atribucion": "Guía"}}},
        {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "titulo", "texto": "Eventos de Scrum"}},
        {"tipo": "escribir_texto", "slide": 2, "payload": {"campo": "cuerpo", "texto": "El Daily dura 15 minutos."}},
        {"tipo": "run_finalizada", "slide": None, "payload": {"estado_final": estado}},
    ]


def _guion(estilo="tipografia_cinetica"):
    return {
        "estilo": estilo, "formato": "reel_9x16", "marca": "Fidalia", "atribucion": "Fuente: Guía",
        "escenas": [
            {"tipo": "portada", "texto": "Eventos de Scrum", "segundos": 3.5},
            {"tipo": "dato", "texto": "El Daily dura 15 minutos.", "destacar": "15 minutos", "numero": 15,
             "unidad": "min", "segundos": 4},
            {"tipo": "cierre", "texto": "Guárdalo para después", "segundos": 3},
        ],
    }


def _ejecucion(video=None, estado="aprobada", run_id="run_r"):
    # «Reel» solo por defecto: el único que el servidor hace por su cuenta (RV4).
    entrada = {"pieza": "carrusel"} | ({"video": {"principal": True} | video} if video else {})
    return SimpleNamespace(run_id=run_id, entrada=entrada, eventos=_eventos(estado), obtener_imagen=lambda ref: None)


class _Director:
    def __init__(self, error=None):
        self.llamadas, self.error = [], error

    async def __call__(self, cliente, textos, **kw):
        self.llamadas.append(kw)
        if self.error:
            raise self.error
        return SimpleNamespace(guion=_guion(kw["estilo_pedido"]) | {"musica": {"pista": DEL_DIRECTOR}})


class _Render:
    def __init__(self):
        self.guiones = []

    async def __call__(self, guion, salida, al_progreso):
        self.guiones.append(guion)
        al_progreso(50)
        salida.write_bytes(b"mp4")
        return ["Escena 2: hay textos encimados."]


@pytest.fixture(autouse=True)
def _limpio(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "VIDEOS_DIR", tmp_path)
    reel_auto._reels.clear()
    reel_auto._previas.clear()
    reel_auto._reintentos.clear()
    yield
    reel_auto._reels.clear()
    reel_auto._previas.clear()
    reel_auto._reintentos.clear()


def _producir(ejecucion, director, render):
    tareas = []
    estado = reel_auto.lanzar_reel(ejecucion, object(), tareas.append, dirigir=director, render=render)
    for t in tareas:
        asyncio.run(t)
    return estado, tareas


def test_sin_reel_pedido_no_aprobado_o_sin_llm_no_se_lanza():
    lanzadas = []
    assert reel_auto.lanzar_reel(_ejecucion(), object(), lanzadas.append) is None
    assert reel_auto.lanzar_reel(_ejecucion({"estilo": "poster_plano"}, "rechazada"), object(), lanzadas.append) is None
    assert reel_auto.lanzar_reel(_ejecucion({"estilo": "poster_plano"}), None, lanzadas.append) is None
    assert lanzadas == []


def test_aprobado_arma_el_guion_con_el_estilo_y_renderiza():
    director, render = _Director(), _Render()
    estado, tareas = _producir(_ejecucion({"estilo": "tipografia_cinetica"}), director, render)
    assert len(tareas) == 1
    assert director.llamadas[0]["estilo_pedido"] == "tipografia_cinetica"
    assert director.llamadas[0]["atribucion"] == "Fuente: Guía"
    # Sin música pedida, queda la que eligió el Director.
    assert estado.musica == DEL_DIRECTOR
    guion = _guion() | {"musica": {"pista": DEL_DIRECTOR}}
    assert estado.estado == "listo" and estado.pct == 100, estado.motivos
    assert estado.como_dict()["avisos"] == ["Escena 2: hay textos encimados."]  # la revisión previa llega a la pantalla
    assert estado.url == f"/api/runs/run_r/video/mp4/{nombre_mp4('run_r', guion)}"
    assert (config.VIDEOS_DIR / "run_r" / nombre_mp4("run_r", guion)).read_bytes() == b"mp4"
    assert not list(config.VIDEOS_DIR.glob("run_r/*.parcial.mp4"))


def test_la_musica_pedida_manda_sobre_la_del_director():
    render = _Render()
    estado, _ = _producir(_ejecucion({"estilo": "poster_plano", "musica": {"pista": PISTA}}), _Director(), render)
    assert estado.estado == "listo" and estado.musica == PISTA
    assert render.guiones[0]["musica"] == {"pista": PISTA}


def test_no_se_lanza_dos_veces_y_no_se_renderiza_un_guion_ya_hecho():
    ejecucion = _ejecucion({"estilo": "poster_plano", "musica": {"pista": PISTA}})
    guion = _guion("poster_plano") | {"musica": {"pista": PISTA}}
    archivo = config.VIDEOS_DIR / "run_r" / nombre_mp4("run_r", guion)
    archivo.parent.mkdir(parents=True)
    archivo.write_bytes(b"viejo")
    render = _Render()
    estado, _ = _producir(ejecucion, _Director(), render)
    assert estado.estado == "listo" and render.guiones == [] and archivo.read_bytes() == b"viejo"
    otras = []
    assert reel_auto.lanzar_reel(ejecucion, object(), otras.append) is estado and otras == []


def test_si_el_director_falla_queda_el_error():
    estado, _ = _producir(_ejecucion({"estilo": "poster_plano"}), _Director(AgenteError("x", "sin cupo")), _Render())
    assert estado.estado == "error" and estado.motivos == ["sin cupo"]


def test_un_texto_que_no_es_del_carrusel_no_se_renderiza():
    class _Infiel(_Director):
        async def __call__(self, cliente, textos, **kw):
            g = _guion()
            g["escenas"][1]["texto"] = "Otra cosa de 15 minutos."
            return SimpleNamespace(guion=g)

    render = _Render()
    estado, _ = _producir(_ejecucion({"estilo": "poster_plano"}), _Infiel(), render)
    assert estado.estado == "error" and "aprobados" in estado.motivos[0] and render.guiones == []


def test_finalizar_con_reel_lanza_despues_del_orquestador():
    orden = []

    async def orquestador():
        orden.append("run")

    def lanzar(corutina):
        orden.append("reel")
        corutina.close()

    asyncio.run(reel_auto.finalizar_con_reel(orquestador(), _ejecucion({"estilo": "poster_plano"}), object(), lanzar))
    assert orden == ["run", "reel"]


def test_reintentar_relanza_solo_un_reel_en_error_y_hasta_3_veces():
    ejecucion = _ejecucion({"estilo": "poster_plano"})
    estado, _ = _producir(ejecucion, _Director(AgenteError("x", "sin cupo")), _Render())
    assert estado.estado == "error"

    def reintentar(director):
        tareas = []
        nuevo = reel_auto.reintentar_reel(ejecucion, object(), tareas.append, dirigir=director, render=_Render())
        for t in tareas:
            asyncio.run(t)
        return nuevo, tareas

    nuevo, tareas = reintentar(_Director(AgenteError("x", "otra vez")))
    assert len(tareas) == 1 and nuevo is not estado and nuevo.motivos == ["otra vez"]
    assert reel_auto.reintentos_restantes("run_r") == 2
    nuevo, _ = reintentar(_Director())
    assert nuevo.estado == "listo"
    # Ya está listo: reintentar no relanza ni gasta un intento (un doble clic no hace dos renders).
    otra, tareas = reintentar(_Director())
    assert otra is nuevo and tareas == [] and reel_auto.reintentos_restantes("run_r") == 1
    reel_auto._reels["run_r"].estado = "error"
    reintentar(_Director(AgenteError("x", "no")))
    with pytest.raises(reel_auto.SinReintentos):
        reintentar(_Director())


class _Registro:
    def __init__(self, runs):
        self.runs, self.lanzadas = runs, []

    async def obtener_o_cargar(self, run_id):
        return self.runs.get(run_id)

    def lanzar(self, corutina, ejecucion=None):
        self.lanzadas.append(corutina)
        corutina.close()


def _cliente(runs, real=True):
    registro = _Registro(runs)
    app.dependency_overrides[obtener_registro_runs] = lambda: registro
    contexto = SimpleNamespace(cliente=object()) if real else None
    app.dependency_overrides[obtener_contexto] = lambda: contexto
    return TestClient(app), registro


def test_ruta_estado_del_reel():
    try:
        c, registro = _cliente({"sin": _ejecucion(), "con": _ejecucion({"estilo": "poster_plano"}, run_id="con")})
        assert c.get("/api/runs/sin/video/auto").json() == {"estado": "ninguno"}
        r = c.get("/api/runs/con/video/auto").json()
        assert r["estado"] == "guion" and r["estilo"] == "poster_plano" and len(registro.lanzadas) == 1
        assert r["principal"] is True
        c.get("/api/runs/con/video/auto")
        assert len(registro.lanzadas) == 1  # consultar no lo relanza
        assert c.get("/api/runs/nada/video/auto").status_code == 404
        # «↻ Reintentar»: mientras se arma no relanza; en error sí, y avisa cuántos intentos quedan.
        assert c.post("/api/runs/con/video/auto/reintentar").json()["reintentos"] == 3
        assert len(registro.lanzadas) == 1
        reel_auto._reels["con"].estado = "error"
        r = c.post("/api/runs/con/video/auto/reintentar").json()
        assert r["estado"] == "guion" and r["reintentos"] == 2 and len(registro.lanzadas) == 2
        assert c.post("/api/runs/sin/video/auto/reintentar").status_code == 409
        reel_auto._reintentos["con"] = 3
        reel_auto._reels["con"].estado = "error"
        assert c.post("/api/runs/con/video/auto/reintentar").status_code == 429
        c, _ = _cliente({"con": _ejecucion({"estilo": "poster_plano"}, run_id="otro")}, real=False)
        r = c.get("/api/runs/con/video/auto").json()
        assert r["estado"] == "ninguno" and "modo real" in r["motivos"][0]
    finally:
        app.dependency_overrides.clear()


def test_marca_reel_de_run_iniciada():
    assert reel_auto.marca_reel({"pieza": "carrusel"}) == {}
    assert reel_auto.marca_reel({"video": {"estilo": "poster_plano"}}) == {"reel": "extra", "reel_estilo": "poster_plano"}
    assert reel_auto.marca_reel({"video": {"estilo": "tipografia_cinetica", "principal": True}}) == {
        "reel": "principal", "reel_estilo": "tipografia_cinetica"}
    # Con la marca puesta, el run_iniciada de una grabación sigue cumpliendo el contrato; un valor raro, no.
    import json
    from pathlib import Path

    from app.events.validador import comprobar_evento
    grabacion = json.loads((Path(__file__).resolve().parents[2] / "contracts/recordings/b5_cifra_inventada.json").read_text("utf-8"))
    evento = next(e for e in grabacion["eventos"] if e["tipo"] == "run_iniciada")
    marca = {"reel": "principal", "reel_estilo": "tipografia_cinetica"}
    assert comprobar_evento({**evento, "payload": {**evento["payload"], **marca}}) == []
    assert comprobar_evento({**evento, "payload": {**evento["payload"], **marca, "reel_estilo": "acuarela"}}) != []
    assert comprobar_evento({**evento, "payload": {**evento["payload"], "reel": "otro"}}) != []


# ---------------------------------------------------------------- vencimiento y reinicio


def test_tras_un_reinicio_entrega_el_mismo_reel_sin_volver_a_hacerlo():
    ejecucion, director, render = _ejecucion({"estilo": "poster_plano"}), _Director(), _Render()
    primero, _ = _producir(ejecucion, director, render)
    reel_auto._reels.clear()
    segundo, _ = _producir(ejecucion, director, render)
    assert segundo.estado == "listo" and segundo.url == primero.url and segundo.avisos == primero.avisos
    assert len(director.llamadas) == len(render.guiones) == 1
    # Si cambió un texto aprobado, el anotado no sirve.
    reel_auto._reels.clear()
    ejecucion.eventos[1]["payload"]["texto"] = "Eventos de Scrum hoy"
    _producir(ejecucion, director, render)
    assert len(director.llamadas) == 2


def test_un_reel_vencido_lo_dice_y_se_puede_volver_a_hacer(monkeypatch):
    ejecucion, director, render = _ejecucion({"estilo": "poster_plano"}), _Director(), _Render()

    async def vencido(*_):
        return "2020-01-01T00:00:00+00:00"

    monkeypatch.setattr(reel_auto, "vence", vencido)
    estado, _ = _producir(ejecucion, director, render)
    next(config.VIDEOS_DIR.glob("run_r/*.mp4")).unlink()  # lo borró el vencimiento
    assert reel_auto.lanzar_reel(ejecucion, object(), None).estado == "vencido"  # con el servidor prendido
    reel_auto._reels.clear()
    estado, _ = _producir(ejecucion, director, render)  # y tras un reinicio
    assert estado.estado == "vencido" and estado.url is None and "30 días" in estado.motivos[0]
    assert len(director.llamadas) == 1
    tareas = []
    nuevo = reel_auto.reintentar_reel(ejecucion, object(), tareas.append, dirigir=director, render=render)
    asyncio.run(tareas[0])
    assert nuevo.estado == "listo" and len(director.llamadas) == 2


# ---------------------------------------------------------------- R2 · efecto de letra del Reel

def _plantilla(efecto=None):
    payload = {"plantilla_id": "x"} | ({"efecto": efecto} if efecto else {})
    return {"tipo": "plantilla_elegida", "payload": payload}


def test_efecto_reel_hereda_el_de_la_pieza():
    entrada = {"video": {"estilo": "poster_plano"}}
    assert reel_auto.efecto_reel(entrada, [_plantilla("neon")]) == "neon"
    assert reel_auto.efecto_reel(entrada, [_plantilla()]) is None


def test_efecto_reel_pedido_manda_y_ninguno_lo_apaga():
    eventos = [_plantilla("neon")]
    assert reel_auto.efecto_reel({"video": {"estilo": "poster_plano", "efecto": "peluche"}}, eventos) == "peluche"
    assert reel_auto.efecto_reel({"video": {"estilo": "poster_plano", "efecto": "ninguno"}}, eventos) is None


def test_con_efecto_pone_o_quita_la_clave():
    ej = SimpleNamespace(entrada={"video": {"estilo": "poster_plano"}}, eventos=[_plantilla("holografico")])
    assert reel_auto.con_efecto({"estilo": "poster_plano"}, ej)["efecto"] == "holografico"
    ej.eventos = [_plantilla()]
    assert "efecto" not in reel_auto.con_efecto({"estilo": "poster_plano", "efecto": "neon"}, ej)


def test_con_efecto_lleva_los_lugares_pedidos():
    ej = SimpleNamespace(entrada={"video": {"estilo": "poster_plano", "efecto_en": ["cifra"]}}, eventos=[_plantilla("neon")])
    assert reel_auto.con_efecto({"estilo": "poster_plano"}, ej)["efecto_en"] == ["cifra"]
    ej.eventos = [_plantilla()]
    assert "efecto_en" not in reel_auto.con_efecto({"estilo": "poster_plano"}, ej)


def test_marca_reel_lleva_la_letra_pedida():
    marca = reel_auto.marca_reel({"video": {"estilo": "zine", "efecto": "peluche", "efecto_en": ["cifra"]}})
    assert marca == {"reel": "extra", "reel_estilo": "zine", "reel_efecto": "peluche", "reel_efecto_en": ["cifra"]}
    import json
    from pathlib import Path

    from app.events.validador import comprobar_evento
    grabacion = json.loads((Path(__file__).resolve().parents[2] / "contracts/recordings/b5_cifra_inventada.json").read_text("utf-8"))
    evento = next(e for e in grabacion["eventos"] if e["tipo"] == "run_iniciada")
    assert comprobar_evento({**evento, "payload": {**evento["payload"], **marca}}) == []
    assert comprobar_evento({**evento, "payload": {**evento["payload"], **marca, "reel_efecto": "ninguno"}}) == []
    assert comprobar_evento({**evento, "payload": {**evento["payload"], **marca, "reel_efecto": "fuego"}}) != []


# ---------------------------------------------------------------- R3 · tipo de publicación en el Reel

def test_los_enfoques_cubren_los_tipos_del_contrato():
    import json
    from pathlib import Path

    from app.agentes.director_video import ENFOQUES
    comun = json.loads((Path(__file__).resolve().parents[2] / "contracts/common.schema.json").read_text("utf-8"))
    assert set(ENFOQUES) == set(comun["$defs"]["publicacion_id"]["enum"])


def test_el_director_del_video_recibe_el_tipo_de_publicacion():
    ejecucion, director = _ejecucion({"estilo": "poster_plano"}), _Director()
    ejecucion.entrada["destino"] = {"publicacion": "promocion"}
    _producir(ejecucion, director, _Render())
    assert director.llamadas[0]["publicacion"] == "promocion"


def test_con_efecto_lleva_el_tamano_de_letra_de_la_pieza():
    """TL3: el Reel sale con el tamaño elegido, con efecto o sin él; sin elección, la mediana del estilo."""
    paso = _plantilla()
    paso["payload"]["tamano_letra"] = "grande"
    ej = SimpleNamespace(entrada={"video": {"estilo": "zine"}}, eventos=[paso])
    assert reel_auto.con_efecto({"estilo": "zine"}, ej) == {"estilo": "zine", "tamano_letra": "grande"}
    ej.eventos = [_plantilla("neon")]
    assert reel_auto.con_efecto({"estilo": "zine", "tamano_letra": "grande"}, ej) == {"estilo": "zine", "efecto": "neon"}


# ---------------------------------------------------------------- E4-3 · la marca de la persona en el Reel

LOGO = {"src": "/api/runs/run_a/imagenes/logo-marca"}


@pytest.mark.parametrize(("marca", "nombre", "firma"), [
    ({"nombre": "Café Luna", "usuario": "cafe.luna", "logo": "logo-marca"}, "Café Luna",
     {"usuario": "cafe.luna", "logo": {**LOGO, "alt": "Logo de Café Luna"}}),
    ({"nombre": "Café Luna"}, "Café Luna", {}),
    ({"usuario": "cafe.luna"}, "@cafe.luna", {}),
    ({"nombre": "Luna", "usuario": "luna"}, "@luna", {}),  # dice lo mismo: una sola vez
])
def test_con_firma_pone_la_marca_de_run_iniciada(marca, nombre, firma):
    ej = SimpleNamespace(run_id="run_a", eventos=[{"tipo": "run_iniciada", "payload": {"marca": marca}}])
    assert reel_auto.con_firma({"marca": "Fidalia"}, ej) == {"marca": nombre, "firma": firma}


@pytest.mark.parametrize("payload", [{}, {"marca": {"logo": "logo-marca"}}])
def test_sin_nombre_ni_usuario_firma_fidalia_y_no_vale_la_del_navegador(payload):
    ej = SimpleNamespace(run_id="run_a", eventos=[{"tipo": "run_iniciada", "payload": payload}])
    assert reel_auto.con_firma({"marca": "Fidalia", "firma": {"usuario": "otro"}}, ej) == {"marca": "Fidalia"}


def test_la_letra_elegida_mirando_el_reel_manda_sobre_la_pedida():
    ej = SimpleNamespace(entrada={"video": {"estilo": "zine", "efecto": "lava", "efecto_en": ["cifra"]}}, eventos=[_plantilla("neon")],
                         ajustes={"reel": {"efecto": "peluche"}})
    assert reel_auto.con_efecto({"estilo": "zine"}, ej) == {"estilo": "zine", "efecto": "peluche"}
    ej.ajustes = {"reel": {"efecto_en": ["titulo"]}}  # «como la pieza», solo en el título
    assert reel_auto.con_efecto({"estilo": "zine"}, ej) == {"estilo": "zine", "efecto": "neon", "efecto_en": ["titulo"]}
    ej.ajustes = {"reel": {"efecto": "ninguno"}}
    assert reel_auto.con_efecto({"estilo": "zine"}, ej) == {"estilo": "zine"}


# ---------------------------------------------------------------- RV4 · con una pieza, el Reel lo arma la persona


def test_con_carrusel_mas_reel_no_se_hace_solo():
    lanzadas = []
    ej = _ejecucion({"estilo": "poster_plano", "principal": False})
    assert reel_auto.lanzar_reel(ej, object(), lanzadas.append) is None and lanzadas == []
    try:
        c, registro = _cliente({"run_r": ej})
        assert c.get("/api/runs/run_r/video/auto").json() == {"estado": "ninguno"} and registro.lanzadas == []
        assert c.post("/api/runs/run_r/video/auto/reintentar").status_code == 409
    finally:
        app.dependency_overrides.clear()


@pytest.mark.parametrize("video", [None, {"estilo": "poster_plano", "principal": False}])
def test_el_mp4_que_armo_la_persona_queda_en_la_descarga(video):
    ej = _ejecucion(video)
    guion = _guion("zine") | {"musica": {"pista": PISTA}}
    nombre = nombre_mp4("run_r", guion)
    assert asyncio.run(reel_auto.recuperar_reel(ej)) is None
    (config.VIDEOS_DIR / "run_r").mkdir(parents=True)
    (config.VIDEOS_DIR / "run_r" / nombre).write_bytes(b"mp4")
    asyncio.run(reel_auto.anotar_hecho(ej, guion, nombre, None))
    hecho = asyncio.run(reel_auto.recuperar_reel(ej))
    assert (hecho.estado, hecho.url, hecho.musica) == ("listo", f"/api/runs/run_r/video/mp4/{nombre}", PISTA)
    # Otro MP4 reemplaza al anterior; con un texto corregido ya no sirve ninguno.
    otro = nombre_mp4("run_r", _guion("cromo"))
    (config.VIDEOS_DIR / "run_r" / otro).write_bytes(b"mp4")
    asyncio.run(reel_auto.anotar_hecho(ej, _guion("cromo"), otro, None))
    assert asyncio.run(reel_auto.recuperar_reel(ej)).url.endswith(otro)
    reel_auto.olvidar_reel("run_r")
    ej.ajustes = {"textos": [{"slide": 1, "campo": "titulo", "texto": "Otro"}]}
    assert asyncio.run(reel_auto.recuperar_reel(ej)) is None


def test_con_reel_solo_tambien_queda_el_ultimo_que_bajo():
    ej = _ejecucion({"estilo": "poster_plano"})
    _producir(ej, _Director(), _Render())
    (config.VIDEOS_DIR / "run_r" / "otro.mp4").write_bytes(b"mp4")
    asyncio.run(reel_auto.anotar_hecho(ej, _guion("zine"), "otro.mp4", None))
    assert asyncio.run(reel_auto.recuperar_reel(ej)).url.endswith("otro.mp4")


def test_run_iniciada_lleva_la_musica_elegida():
    assert reel_auto.marca_reel({"video": {"estilo": "zine", "musica": {"pista": PISTA}}})["reel_pista"] == PISTA


def test_run_iniciada_dice_que_se_quiso_publicar():
    """Carrusel y Reel llevan el tipo elegido (la pantalla muestra «Carrusel · Promoción»); sin elegir, el campo no va."""
    from types import SimpleNamespace

    from app.runs import orquestador_real, orquestador_reel

    fuente = {"idioma_salida": "es", "tipo": "documento", "atribucion": "A", "licencia": "L"}
    for armar in (orquestador_real._payload_run_iniciada, orquestador_reel.payload_run_iniciada):
        for destino, esperado in (({"red": "instagram", "publicacion": "promocion"}, "promocion"), ({"red": "instagram"}, None)):
            ejecucion = SimpleNamespace(run_id="run_1", marca={}, resolucion=SimpleNamespace(num_slides=6),
                                        entrada={"fuente": fuente, "destino": destino})
            payload = armar(ejecucion)
            assert payload.get("publicacion") == esperado and ("publicacion" in payload) == (esperado is not None)
