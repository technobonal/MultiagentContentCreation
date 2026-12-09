"""SD1c-2 · Cada uno su dashboard: Calidad, rechazos y lecciones solo de quien pide; las lecciones aprobadas de un
cliente solo viajan a sus runs, y el tope es por usuario."""
import json

import pytest
from fastapi.testclient import TestClient

from app import config
from app.agentes import lecciones as lecc
from app.almacen.local import AlmacenLocal
from app.cuentas import Cuentas, visible_para
from app.main import app
from tests.test_rutas_aprendizaje import _linea


@pytest.fixture
def entorno(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "frank@ejemplo.com")
    for nombre in ("METRICAS_ARCHIVO", "RECHAZOS_ARCHIVO", "LECCIONES_ARCHIVO"):
        monkeypatch.setattr(config, nombre, tmp_path / nombre.lower())
    monkeypatch.setattr(config, "LECCIONES_MAX_POR_AGENTE", 1)
    cuentas = Cuentas(AlmacenLocal(config.ALMACEN_DIR))
    usuarios = {n: cuentas.crear_usuario(f"{n}@ejemplo.com", n, "clave de prueba 1") for n in ("ana", "beto", "frank")}

    def metrica(run_id, dueno=None, responsable="redactor"):
        dato = json.loads(_linea(run_id, "2026-12-09T10:00:00-03:00", responsable))
        return json.dumps({**dato, **({"dueno": dueno} if dueno else {})})

    config.METRICAS_ARCHIVO.write_text("\n".join([
        metrica("r_ana", usuarios["ana"].id), metrica("r_ana2", usuarios["ana"].id),
        metrica("r_beto", usuarios["beto"].id), metrica("r_viejo"),  # sin dueño: de antes de las cuentas
    ]) + "\n", encoding="utf-8")

    def cliente_de(nombre):
        c = TestClient(app)
        assert c.post("/api/sesion", json={"email": f"{nombre}@ejemplo.com", "clave": "clave de prueba 1"}).status_code == 200
        return c

    return usuarios, cliente_de


def test_cada_uno_ve_solo_sus_metricas(entorno):
    _, cliente_de = entorno
    assert cliente_de("ana").get("/api/aprendizaje").json()["resumen"]["runs"] == 2
    assert cliente_de("beto").get("/api/aprendizaje").json()["resumen"]["runs"] == 1
    assert cliente_de("frank").get("/api/aprendizaje").json()["resumen"]["runs"] == 1  # el viejo, por legado


def test_las_lecciones_son_de_cada_uno_con_su_propio_tope(entorno):
    usuarios, cliente_de = entorno
    ana, beto = cliente_de("ana"), cliente_de("beto")
    leccion = {"agente": "redactor", "texto": "No agregues datos que la fuente no dice.", "estado": "aprobada"}
    assert ana.post("/api/lecciones/decidir", json=leccion).status_code == 200
    # El tope (1) es por usuario: Beto puede aprobar la suya aunque Ana ya llenó el de ella.
    assert beto.post("/api/lecciones/decidir", json={**leccion, "texto": "Usá cifras de la fuente."}).status_code == 200
    assert ana.post("/api/lecciones/decidir", json={**leccion, "texto": "Otra más."}).status_code == 409
    assert [l["texto"] for l in ana.get("/api/lecciones").json()["aprobadas"]] == [leccion["texto"]]
    assert [l["texto"] for l in beto.get("/api/lecciones").json()["aprobadas"]] == ["Usá cifras de la fuente."]
    # Y solo viajan a los runs de su dueño.
    bloques_ana = lecc.bloques_por_agente(config.LECCIONES_ARCHIVO, 5, visible_para(usuarios["ana"].id))
    assert "No agregues datos" in bloques_ana["redactor"] and "cifras" not in bloques_ana["redactor"]
    # Revocar la de Ana no toca la de Beto.
    assert ana.post("/api/lecciones/decidir", json={**leccion, "estado": "candidata"}).status_code == 200
    assert len(beto.get("/api/lecciones").json()["aprobadas"]) == 1


def test_sin_cuentas_las_lecciones_viajan_a_todos(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CUENTAS", False)
    ruta = tmp_path / "lecciones.json"
    lecc.guardar(ruta, [lecc.Leccion("redactor", "Una lección.", "r", "f", "aprobada", dueno="u_x")])
    assert visible_para("local") is None
    assert "Una lección." in lecc.bloques_por_agente(ruta, 5, visible_para("local"))["redactor"]
