"""RM1-e · Render del MP4: fidelidad del guion antes de gastar CPU, el proceso de Node y las rutas."""

import asyncio
import json
import sys
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import config
from app.api import video
from app.main import app
from app.runs.registro import obtener_registro_runs
from app.video.render import RenderError, preparar_guion, renderizar

TEXTOS = {(1, "titulo"): "Eventos de Scrum", (2, "cuerpo"): "El Daily dura 15 minutos."}
FOTO = (b"\x89PNGdatos", "image/png")


def _guion(**cambios):
    g = {
        "estilo": "poster_plano",
        "formato": "reel_9x16",
        "marca": "Fidalia",
        "atribucion": "Fuente: Guía",
        "escenas": [
            {"tipo": "portada", "texto": "Eventos de Scrum", "segundos": 3.5,
             "imagen": {"src": "/api/runs/run_a/imagenes/foto-1", "alt": "Equipo"}},
            {"tipo": "dato", "texto": "El Daily dura 15 minutos.", "destacar": "15 minutos", "numero": 15, "unidad": "min", "segundos": 4},
            {"tipo": "cierre", "texto": "Guardalo para después", "segundos": 3},
        ],
    }
    g.update(cambios)
    return g


def _imagen(ref):
    return FOTO if ref == "foto-1" else None


def test_preparar_cambia_las_fotos_por_data_url():
    g = preparar_guion(_guion(), "run_a", TEXTOS, _imagen)
    assert g["escenas"][0]["imagen"]["src"].startswith("data:image/png;base64,")
    assert g["escenas"][0]["imagen"]["alt"] == "Equipo"


@pytest.mark.parametrize(
    ("cambiar", "motivo"),
    [
        (lambda e: e[1].update(texto="El Daily dura 15 minutos y es opcional.", destacar="15 minutos"), "aprobados"),
        (lambda e: e[0]["imagen"].update(src="/api/runs/run_otro/imagenes/foto-1"), "foto"),
        (lambda e: e[0]["imagen"].update(src="/api/runs/run_a/imagenes/foto-9"), "foto"),
        (lambda e: e[2].update(texto="Comprá ya"), "aprobados"),
    ],
)
def test_preparar_rechaza_lo_que_no_es_del_carrusel(cambiar, motivo):
    g = _guion()
    cambiar(g["escenas"])
    with pytest.raises(RenderError) as exc:
        preparar_guion(g, "run_a", TEXTOS, _imagen)
    assert any(motivo in m for m in exc.value.motivos)


def test_renderizar_reenvia_progreso_y_detecta_fallas(tmp_path):
    falso = tmp_path / "render.py"
    falso.write_text(
        "import json, sys\n"
        "if 'falla' in open(sys.argv[1]).read(): sys.stderr.write('boom'); sys.exit(1)\n"
        "for p in (0, 50, 100): print(json.dumps({'tipo': 'progreso', 'pct': p}))\n"
        "print('aviso suelto')\n"
        "open(sys.argv[2], 'wb').write(b'mp4')\n"
        "print(json.dumps({'tipo': 'listo'}))\n",
        encoding="utf-8",
    )
    vistos = []
    salida = tmp_path / "v" / "a.mp4"
    asyncio.run(renderizar({"x": 1}, salida, vistos.append, node=sys.executable, script=falso))
    assert vistos == [0, 50, 100] and salida.read_bytes() == b"mp4"
    with pytest.raises(RenderError, match="boom"):
        asyncio.run(renderizar({"falla": 1}, tmp_path / "b.mp4", vistos.append, node=sys.executable, script=falso))


class _Registro:
    def __init__(self, runs):
        self.runs = runs

    async def obtener_o_cargar(self, run_id):
        return self.runs.get(run_id)


def _ejecucion(estado="aprobada"):
    eventos = [
        {"tipo": "run_iniciada", "slide": None, "payload": {}},
        {"tipo": "escribir_texto", "slide": 1, "payload": {"campo": "titulo", "texto": "Eventos de Scrum"}},
        {"tipo": "escribir_texto", "slide": 2, "payload": {"campo": "cuerpo", "texto": "El Daily dura 15 minutos."}},
        {"tipo": "run_finalizada", "slide": None, "payload": {"estado_final": estado}},
    ]
    return SimpleNamespace(eventos=eventos, obtener_imagen=_imagen)


def test_rutas_renderizan_una_vez_y_entregan_el_archivo(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "VIDEOS_DIR", tmp_path)
    video._renders.clear()
    llamadas = []

    async def render_falso(guion, salida, al_progreso):
        llamadas.append(guion)
        al_progreso(100)
        salida.parent.mkdir(parents=True, exist_ok=True)
        salida.write_bytes(b"mp4")

    monkeypatch.setattr(video, "renderizar", render_falso)
    app.dependency_overrides[obtener_registro_runs] = lambda: _Registro({"run_a": _ejecucion(), "run_r": _ejecucion("rechazada")})
    try:
        c = TestClient(app)
        r = c.post("/api/runs/run_a/video/mp4", json={"guion": _guion()})
        lineas = [json.loads(x) for x in r.text.splitlines() if x.strip()]
        assert lineas[-1]["tipo"] == "listo" and len(llamadas) == 1
        # El mismo guion no se vuelve a renderizar.
        r2 = c.post("/api/runs/run_a/video/mp4", json={"guion": _guion()})
        assert json.loads(r2.text.splitlines()[0])["url"] == lineas[-1]["url"] and len(llamadas) == 1
        archivo = c.get(lineas[-1]["url"])
        assert archivo.status_code == 200 and archivo.content == b"mp4" and archivo.headers["content-type"] == "video/mp4"
        # Rechazos: run sin aprobar, guion infiel y nombres raros.
        assert c.post("/api/runs/run_r/video/mp4", json={"guion": _guion()}).status_code == 409
        infiel = _guion()
        infiel["escenas"][0]["texto"] = "Otra cosa"
        infiel["escenas"][0].pop("destacar", None)
        assert c.post("/api/runs/run_a/video/mp4", json={"guion": infiel}).status_code == 422
        assert c.get("/api/runs/run_a/video/mp4/..%2Fsecreto.mp4").status_code == 404
        assert c.get("/api/runs/run_a/video/mp4/video-run_a-zzzzzzzzzzzz.mp4").status_code == 404
    finally:
        app.dependency_overrides.clear()
