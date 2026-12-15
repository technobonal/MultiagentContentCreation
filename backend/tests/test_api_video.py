"""RM1-d2 · Ruta del Director de video: NDJSON con los roles en vivo y el guion validado al final."""

import json
from types import SimpleNamespace

from fastapi.testclient import TestClient

from app.agentes.cliente_llm import RespuestaLLM
from app.agentes.director_video import ROLES
from app.api import video
from app.api.rutas import obtener_contexto
from app.main import app
from app.runs.registro import obtener_registro_runs

PLAN = {
    "roles": [{"rol": r, "nota": f"nota {r}"} for r in ROLES],
    "estilo": "poster_plano",
    "escenas": [
        {"tipo": "portada", "texto": "T1", "destacar": "Scrum", "segundos": 3.5},
        {"tipo": "dato", "texto": "T2", "destacar": "15 minutos", "numero": 15, "unidad": "min", "segundos": 4},
        {"tipo": "cierre", "texto": "C1", "segundos": 3},
    ],
}


def _eventos(estado="aprobada"):
    return [
        {"tipo": "run_iniciada", "slide": None, "payload": {"idioma_salida": "es", "fuente": {"atribucion": "Guía de Scrum"}}},
        {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "titulo", "texto": "Eventos de Scrum"}},
        {"tipo": "escribir_texto", "slide": 2, "payload": {"campo": "cuerpo", "texto": "El Daily dura 15 minutos."}},
        {"tipo": "run_finalizada", "slide": None, "payload": {"estado_final": estado}},
    ]


class _Registro:
    def __init__(self, runs):
        self.runs = runs

    async def obtener_o_cargar(self, run_id):
        return self.runs.get(run_id)


class _ClienteStreaming:
    def __init__(self, respuestas):
        self.respuestas = list(respuestas)

    async def completar(self, rol, mensajes, **kw):
        texto = self.respuestas.pop(0)
        for fin in range(30, len(texto) + 30, 30):
            kw["al_fragmento"](texto[:fin])
        return RespuestaLLM(texto, "m1", "m1", False, "stop", None, 0.0)


def _cliente(runs, respuestas=(), real=True):
    video._en_curso.clear()
    video._pedidos.clear()
    app.dependency_overrides[obtener_registro_runs] = lambda: _Registro(runs)
    contexto = SimpleNamespace(cliente=_ClienteStreaming(respuestas)) if real else None
    app.dependency_overrides[obtener_contexto] = lambda: contexto
    return TestClient(app)


def _lineas(r):
    return [json.loads(x) for x in r.text.splitlines() if x.strip()]


def test_transmite_roles_en_orden_y_luego_el_guion():
    try:
        c = _cliente({"run_a": SimpleNamespace(eventos=_eventos())}, [json.dumps(PLAN)])
        r = c.post("/api/runs/run_a/video/guion", json={"estilo": "tipografia_cinetica"})
        assert r.status_code == 200 and r.headers["content-type"].startswith("application/x-ndjson")
        lineas = _lineas(r)
        assert lineas[0] == {"tipo": "inicio", "roles": list(ROLES)}
        assert [x["rol"] for x in lineas if x["tipo"] == "rol"] == list(ROLES)
        final = lineas[-1]
        assert final["tipo"] == "guion" and final["guion"]["estilo"] == "tipografia_cinetica"
        assert final["guion"]["atribucion"] == "Fuente: Guía de Scrum"
        assert final["guion"]["escenas"][1]["texto"] == "El Daily dura 15 minutos."
        # VL1: cada escena llega antes del guion, en orden y ya con el texto literal.
        escenas = [x for x in lineas if x["tipo"] == "escena"]
        assert [x["indice"] for x in escenas] == list(range(len(final["guion"]["escenas"])))
        # La escena en vivo trae el texto y el tipo definitivos; los segundos los ajusta después la duración por pieza.
        clave = lambda e: (e["tipo"], e["texto"])  # noqa: E731
        assert [clave(x["escena"]) for x in escenas] == [clave(e) for e in final["guion"]["escenas"]]
        assert sum(e["segundos"] for e in final["guion"]["escenas"]) <= 25  # carrusel: 15-25 s
        assert lineas.index(escenas[-1]) < len(lineas) - 1
        assert "run_a" not in video._en_curso
    finally:
        app.dependency_overrides.clear()


def test_dm1_la_musica_llega_en_vivo_antes_del_guion():
    try:
        c = _cliente({"run_a": SimpleNamespace(eventos=_eventos())}, [json.dumps({**PLAN, "musica": "sambarama"})])
        lineas = _lineas(c.post("/api/runs/run_a/video/guion", json={}))
        musica = [x for x in lineas if x["tipo"] == "musica"]
        assert musica == [{"tipo": "musica", "pista": "sambarama"}]
        assert lineas.index(musica[0]) < len(lineas) - 1
        assert lineas[-1]["guion"]["musica"] == {"pista": "sambarama"}
    finally:
        app.dependency_overrides.clear()


def test_f2_el_director_ve_las_fotos_del_run_y_la_elegida_va_con_su_ruta():
    eventos = _eventos()
    eventos.insert(2, {"tipo": "colocar_imagen", "slide": 1, "payload": {
        "campo": "imagen_producto", "referencia": "foto-1", "licencia": {}, "texto_alternativo": "Equipo reunido"}})
    plan = json.loads(json.dumps(PLAN))
    plan["escenas"][0]["foto"] = "F1"
    try:
        c = _cliente({"run_a": SimpleNamespace(eventos=eventos)}, [json.dumps(plan)])
        cliente = app.dependency_overrides[obtener_contexto]().cliente
        vistos = []
        completar = cliente.completar

        async def espiar(rol, mensajes, **kw):
            vistos.append(mensajes[-1]["content"])
            return await completar(rol, mensajes, **kw)

        cliente.completar = espiar
        final = _lineas(c.post("/api/runs/run_a/video/guion", json={}))[-1]
        assert "F1 (slide 1): Equipo reunido" in vistos[0]
        assert final["guion"]["escenas"][0]["imagen"] == {"src": "/api/runs/run_a/imagenes/foto-1", "alt": "Equipo reunido"}
    finally:
        app.dependency_overrides.clear()


def test_respuesta_invalida_termina_en_error_visible():
    try:
        malo = json.dumps({"escenas": [{"tipo": "portada", "texto": "inventado", "segundos": 3}]})
        c = _cliente({"run_a": SimpleNamespace(eventos=_eventos())}, [malo, malo])
        lineas = _lineas(c.post("/api/runs/run_a/video/guion"))
        assert lineas[-1]["tipo"] == "error" and lineas[-1]["motivos"]
    finally:
        app.dependency_overrides.clear()


def test_rechazos_previos():
    try:
        runs = {"run_a": SimpleNamespace(eventos=_eventos()), "run_r": SimpleNamespace(eventos=_eventos("rechazada"))}
        c = _cliente(runs, [json.dumps(PLAN)] * 5)
        assert c.post("/api/runs/run_x/video/guion").status_code == 404
        assert c.post("/api/runs/run_r/video/guion").status_code == 409
        assert c.post("/api/runs/run_a/video/guion", json={"estilo": "neon"}).status_code == 422
        video._pedidos["run_a"] = 3
        assert c.post("/api/runs/run_a/video/guion").status_code == 409
        c = _cliente(runs, real=False)
        assert c.post("/api/runs/run_a/video/guion").status_code == 503
    finally:
        app.dependency_overrides.clear()
