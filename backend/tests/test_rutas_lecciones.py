"""Pruebas de los endpoints de lecciones (plan A6.3b): GET /api/lecciones y POST /api/lecciones/decidir.

No necesitan un run: usan TestClient y redirigen las rutas de archivos de config a tmp.
"""

import json

import pytest
from fastapi.testclient import TestClient

from app import config
from app.main import app

cliente = TestClient(app)


@pytest.fixture
def archivos(tmp_path, monkeypatch):
    """Apunta rechazos.jsonl y lecciones.json a tmp; devuelve las dos rutas."""
    rechazos = tmp_path / "rechazos.jsonl"
    lecciones = tmp_path / "lecciones.json"
    monkeypatch.setattr(config, "RECHAZOS_ARCHIVO", rechazos)
    monkeypatch.setattr(config, "LECCIONES_ARCHIVO", lecciones)
    monkeypatch.setattr(config, "LECCIONES_MAX_POR_AGENTE", 2)
    return rechazos, lecciones


def _rechazo(**extra):
    base = {"tipo": "rechazo", "run_id": "r1", "fecha": "2026-11-30T10:00:00-03:00", "motivo": "Inventó un dato", "responsable": "redactor"}
    return {**base, **extra}


def test_listar_sin_archivos_devuelve_listas_vacias(archivos):
    r = cliente.get("/api/lecciones")
    assert r.status_code == 200
    cuerpo = r.json()
    assert cuerpo == {"tope_por_agente": 2, "pendientes": [], "aprobadas": [], "descartadas": []}


def test_listar_destila_candidatas_de_los_rechazos(archivos):
    rechazos, _ = archivos
    rechazos.write_text(
        json.dumps(_rechazo(motivo="Falta la fuente")) + "\n" + json.dumps(_rechazo(responsable="revisor", motivo="Cita mal copiada")) + "\n",
        encoding="utf-8",
    )
    cuerpo = cliente.get("/api/lecciones").json()
    assert {l["agente"] for l in cuerpo["pendientes"]} == {"redactor", "revisor"}


def test_aprobar_persiste_y_sale_de_pendientes(archivos):
    rechazos, lecciones = archivos
    rechazos.write_text(json.dumps(_rechazo(motivo="No inventes cifras")) + "\n", encoding="utf-8")
    pendiente = cliente.get("/api/lecciones").json()["pendientes"][0]

    r = cliente.post("/api/lecciones/decidir", json={**pendiente, "estado": "aprobada"})
    assert r.status_code == 200 and r.json()["aprobadas_del_agente"] == 1
    assert lecciones.is_file()  # se guardó

    despues = cliente.get("/api/lecciones").json()
    assert despues["pendientes"] == []  # ya decidida
    assert [l["texto"] for l in despues["aprobadas"]] == ["No inventes cifras"]


def test_decidir_valida_el_cuerpo(archivos):
    assert cliente.post("/api/lecciones/decidir", json={"agente": "marciano", "texto": "x", "estado": "aprobada"}).status_code == 422
    assert cliente.post("/api/lecciones/decidir", json={"agente": "redactor", "texto": "", "estado": "aprobada"}).status_code == 422
    assert cliente.post("/api/lecciones/decidir", json={"agente": "redactor", "texto": "x", "estado": "quizas"}).status_code == 422


def test_aprobar_respeta_el_tope_con_409(archivos):
    _, lecciones = archivos
    for i in range(2):  # tope = 2 (fixture)
        assert cliente.post("/api/lecciones/decidir", json={"agente": "redactor", "texto": f"l{i}", "estado": "aprobada"}).status_code == 200
    r = cliente.post("/api/lecciones/decidir", json={"agente": "redactor", "texto": "la tercera", "estado": "aprobada"})
    assert r.status_code == 409 and "tope" in r.json()["motivos"][0]
