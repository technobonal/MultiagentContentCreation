"""SD1f · «Mis carruseles»: une métricas guardadas y ejecuciones en memoria, del más nuevo al más viejo."""

from types import SimpleNamespace

from app.runs.mis_carruseles import listar
from app.runs.registro import EstadoRun


def _viva(run_id, estado, creado, esperando=False):
    return SimpleNamespace(
        run_id=run_id, estado=estado, creado=creado, esperando_decision=esperando,
        entrada={"fuente": {"referencia": "guia.md"}}, resolucion=SimpleNamespace(plantilla_id="lista"),
    )


def test_une_ordena_y_prefiere_las_metricas():
    metricas = [
        {"run_id": "run_a", "fecha": "2026-12-01T10:00:00", "fuente": "a.md", "plantilla_id": "lista",
         "estado_final": "aprobada", "sello": {"afirmaciones_respaldadas": 5, "afirmaciones_totales": 6}},
    ]
    vivas = [
        _viva("run_a", EstadoRun.TERMINADA, "2026-12-01T09:59:00"),  # ya está en métricas: no se duplica
        _viva("run_b", EstadoRun.EN_CURSO, "2026-12-03T10:00:00", esperando=True),
        _viva("run_c", EstadoRun.EN_CURSO, "2026-12-02T10:00:00"),
        _viva("run_d", EstadoRun.FALLIDA, "2026-11-30T10:00:00"),
    ]
    filas = listar(metricas, vivas)
    assert [f["run_id"] for f in filas] == ["run_b", "run_c", "run_a", "run_d"]
    assert [f["estado"] for f in filas] == ["esperando_decision", "en_curso", "aprobada", "fallida"]
    assert (filas[2]["respaldadas"], filas[2]["totales"]) == (5, 6)
    assert filas[0]["fuente"] == "guia.md" and filas[0]["plantilla_id"] == "lista"


def test_respeta_el_tope_y_tolera_metricas_sin_sello():
    metricas = [{"run_id": f"run_{i:03d}", "fecha": f"2026-12-01T10:{i:02d}:00"} for i in range(5)]
    filas = listar(metricas, [], tope=3)
    assert [f["run_id"] for f in filas] == ["run_004", "run_003", "run_002"]
    assert filas[0]["respaldadas"] is None and filas[0]["estado"] == "terminado"
