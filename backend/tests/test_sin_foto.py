"""F5b: un slide que se queda sin foto reacomoda su texto (disposición «sin_foto» en su colocar_fondo)."""
import json
from pathlib import Path

from app.events.validador import comprobar_evento
from app.runs.orquestador_real import disposiciones_sin_foto

FICHA = json.loads(
    (Path(__file__).resolve().parents[2] / "templates/catalog/ig_carrusel_pasos_oscuro_6slides/card.json").read_text(encoding="utf-8")
)


def test_cada_hueco_sin_foto_trae_su_disposicion_y_los_con_foto_no():
    todas = disposiciones_sin_foto(FICHA, {})
    assert sorted(todas) == [1, 2, 3, 4, 5]  # el slide 6 (fuentes) no tiene hueco
    assert todas[3] == {"id": "sin_foto", "elementos": [
        {"campo": "titulo", "y": 425, "alto": 124}, {"campo": "cuerpo", "y": 593, "alto": 312}]}
    con_portada = disposiciones_sin_foto(FICHA, {"imagen_portada": object()})
    assert 1 not in con_portada and 3 in con_portada


def test_una_plantilla_sin_disposicion_sin_foto_no_cambia_nada():
    ficha = {"slides": [{"numero": 1, "campos": [{"nombre": "{{imagen_x}}", "tipo": "imagen"}]}]}
    assert disposiciones_sin_foto(ficha, {}) == {}


def test_el_contrato_acepta_colocar_fondo_con_disposicion():
    base = {"version": "0.1", "run_id": "run_abc", "seq": 1, "timestamp": "2026-12-07T10:00:00Z", "origen": "real",
            "agente": "director_arte", "tipo": "colocar_fondo", "slide": 3,
            "payload": {"fondo": {"tipo": "color", "valor": "#0F172A"}}}
    assert comprobar_evento(base) == []
    con = {**base, "payload": {**base["payload"], "disposicion": disposiciones_sin_foto(FICHA, {})[3]}}
    assert comprobar_evento(con) == []
    malo = {**base, "payload": {**base["payload"], "disposicion": {"id": "sin_foto", "elementos": []}}}
    assert comprobar_evento(malo) != []
