"""GET /api/aprendizaje (plan M2.2): agregado de métricas + lecciones, con filtros. Archivos en tmp."""

import json

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app

cliente = TestClient(app)


@pytest.fixture
def archivos(tmp_path, monkeypatch):
    """metricas_runs.jsonl, rechazos.jsonl y lecciones.json en tmp."""
    rutas = {n: tmp_path / n for n in ("metricas_runs.jsonl", "rechazos.jsonl", "lecciones.json")}
    monkeypatch.setattr(config, "METRICAS_ARCHIVO", rutas["metricas_runs.jsonl"])
    monkeypatch.setattr(config, "RECHAZOS_ARCHIVO", rutas["rechazos.jsonl"])
    monkeypatch.setattr(config, "LECCIONES_ARCHIVO", rutas["lecciones.json"])
    return rutas


def _linea(run_id, fecha, responsable, fuente="a.pdf"):
    return json.dumps({
        "version": 1, "run_id": run_id, "fecha": fecha, "fuente": fuente, "plantilla_id": "geo",
        "estado_final": "aprobada", "decision": {"tipo": "aprobada"},
        "sello": {"afirmaciones_respaldadas": 3, "afirmaciones_totales": 4}, "citas_descartadas": 0,
        "hallazgos": [{"slide": 2, "responsable": responsable, "dimension": "fidelidad", "gravedad": "mayor",
                       "explicacion": "e", "intentos": 1, "estado": "abierto"}],
    })


def test_sin_historial_responde_vacio_y_no_falla(archivos):
    r = cliente.get("/api/aprendizaje")
    assert r.status_code == 200
    c = r.json()
    assert c["resumen"]["runs"] == 0 and c["por_agente"] == [] and c["tendencia"] == []
    assert c["lecciones"]["pendientes"] == [] and c["filtros"]["disponibles"]["fuentes"] == []


def test_agrega_filtra_y_suma_lecciones(archivos):
    archivos["metricas_runs.jsonl"].write_text(
        "\n".join([_linea("r1", "2026-12-01T10:00:00-03:00", "redactor"),
                   _linea("r2", "2026-12-02T10:00:00-03:00", "redactor", fuente="b.md"),
                   _linea("r3", "2026-12-03T10:00:00-03:00", "director_arte"),
                   "esta línea está rota"]) + "\n", encoding="utf-8")
    archivos["rechazos.jsonl"].write_text(json.dumps({
        "tipo": "rechazo", "run_id": "r2", "fecha": "2026-12-02T10:00:00-03:00",
        "motivo": "Inventó un dato", "responsable": "redactor"}) + "\n", encoding="utf-8")

    todo = cliente.get("/api/aprendizaje").json()
    assert todo["resumen"]["runs"] == 3
    assert todo["por_agente"][0]["agente"] == "redactor"
    assert todo["repetidos"][0]["runs"] == 2
    # Una del error repetido (M3.6) y otra del rechazo en 2 runs, con su evidencia.
    pendientes = todo["lecciones"]["pendientes"]
    assert [l["agente"] for l in pendientes] == ["redactor", "redactor"]
    # Primero la del problema repetido (más evidencia), después la del rechazo.
    assert "2 run(s)" in pendientes[0]["evidencia"] and pendientes[1]["evidencia"].startswith("Rechazo del run")
    assert todo["filtros"]["disponibles"]["fuentes"] == ["a.pdf", "b.md"]

    solo = cliente.get("/api/aprendizaje", params={"agente": "director_arte", "desde": "2026-12-02"}).json()
    assert solo["filtros"]["aplicados"]["agente"] == "director_arte"
    assert [t["run_id"] for t in solo["tendencia"]] == ["r2", "r3"]
    assert [h["responsable"] for h in solo["hallazgos"]] == ["director_arte"]
    assert solo["lecciones"]["pendientes"] == []  # la lección candidata es del redactor


@pytest.mark.parametrize("params, parte", [
    ({"desde": "1/12/2026"}, "desde"),
    ({"hasta": "ayer"}, "hasta"),
    ({"agente": "humano"}, "agente"),
])
def test_filtro_mal_formado_da_422(archivos, params, parte):
    r = cliente.get("/api/aprendizaje", params=params)
    assert r.status_code == 422 and any(parte in m for m in r.json()["motivos"])
