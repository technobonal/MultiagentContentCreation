"""Agregado de métricas para la pestaña Aprendizaje (plan M2.1): por código, sobre las líneas guardadas."""

from app.runs.aprendizaje import agregar, filtrar, opciones_de_filtro


def _h(responsable, dimension, estado="corregido", slide=2, explicacion="e", gravedad="mayor"):
    return {"hallazgo_id": "h1", "slide": slide, "responsable": responsable, "dimension": dimension,
            "gravedad": gravedad, "explicacion": explicacion, "intentos": 1, "estado": estado}


def _run(run_id, fecha, hallazgos=(), fuente="a.pdf", plantilla="geo", decision=None, sello=(3, 4), descartadas=0):
    return {"version": 1, "run_id": run_id, "fecha": fecha, "fuente": fuente, "plantilla_id": plantilla,
            "estado_final": "aprobada", "decision": decision,
            "sello": {"afirmaciones_respaldadas": sello[0], "afirmaciones_totales": sello[1]},
            "citas_descartadas": descartadas, "hallazgos": list(hallazgos)}


RUNS = [
    _run("r2", "2026-12-02T10:00:00-03:00", [_h("redactor", "fidelidad", "abierto", explicacion="cifra"),
                                             _h("director_arte", "contraste")],
         decision={"tipo": "rechazada", "responsable": "redactor", "slide": 2}, descartadas=1),
    _run("r1", "2026-12-01T10:00:00-03:00", [_h("redactor", "fidelidad", explicacion="parafrasea")],
         decision={"tipo": "aprobada"}, fuente="b.md"),
    _run("r3", "2026-12-03T10:00:00-03:00", [], plantilla="capsula", decision=None, sello=(4, 4)),
    {"version": 99, "run_id": "futuro", "fecha": "2026-12-04"},  # formato desconocido: se ignora
]


def test_filtra_y_ordena_por_fecha():
    assert [m["run_id"] for m in filtrar(RUNS)] == ["r1", "r2", "r3"]
    assert [m["run_id"] for m in filtrar(RUNS, fuente="a.pdf")] == ["r2", "r3"]
    assert [m["run_id"] for m in filtrar(RUNS, plantilla="capsula")] == ["r3"]
    assert [m["run_id"] for m in filtrar(RUNS, desde="2026-12-02", hasta="2026-12-02")] == ["r2"]
    # Por agente, el run queda pero solo con los hallazgos de ese agente.
    (r2,) = [m for m in filtrar(RUNS, agente="director_arte") if m["run_id"] == "r2"]
    assert [h["responsable"] for h in r2["hallazgos"]] == ["director_arte"]


def test_resumen_y_ranking_por_agente():
    a = agregar(filtrar(RUNS))
    r = a["resumen"]
    assert (r["runs"], r["hallazgos"], r["corregidos"], r["abiertos"]) == (3, 3, 2, 1)
    assert r["tasa_correccion"] == 0.667 and r["citas_descartadas"] == 1
    assert (r["afirmaciones_respaldadas"], r["afirmaciones_totales"]) == (10, 12)
    assert r["decisiones"] == {"rechazada": 1, "aprobada": 1, "sin_decision": 1}
    primero, segundo = a["por_agente"]
    assert (primero["agente"], primero["hallazgos"], primero["abiertos"], primero["rechazos"]) == ("redactor", 2, 1, 1)
    assert primero["por_dimension"] == {"fidelidad": 2}
    assert segundo["agente"] == "director_arte"


def test_un_error_en_dos_runs_es_repetido_y_en_uno_no():
    (rep,) = agregar(filtrar(RUNS))["repetidos"]
    assert (rep["agente"], rep["dimension"], rep["runs"], rep["veces"], rep["abiertos"]) == ("redactor", "fidelidad", 2, 2, 1)
    assert (rep["primer_run"], rep["ultimo_run"]) == ("r1", "r2")
    assert rep["ejemplos"] == ["cifra", "parafrasea"]  # el más reciente primero


def test_tendencia_y_detalle_para_el_drill_down():
    a = agregar(filtrar(RUNS))
    assert [(t["run_id"], t["hallazgos"], t["abiertos"], t["decision"]) for t in a["tendencia"]] == [
        ("r1", 1, 0, "aprobada"), ("r2", 2, 1, "rechazada"), ("r3", 0, 0, "sin_decision")]
    h = [x for x in a["hallazgos"] if x["estado"] == "abierto"][0]
    assert (h["run_id"], h["slide"], h["explicacion"], h["fuente"]) == ("r2", 2, "cifra", "a.pdf")


def test_sin_historial_no_falla():
    a = agregar([])
    assert a["resumen"]["runs"] == 0 and a["resumen"]["tasa_correccion"] is None
    assert a["por_agente"] == a["repetidos"] == a["tendencia"] == a["hallazgos"] == []
    assert opciones_de_filtro([])["desde"] is None


def test_opciones_de_filtro_salen_del_historial():
    o = opciones_de_filtro(RUNS)
    assert o["fuentes"] == ["a.pdf", "b.md"] and o["plantillas"] == ["capsula", "geo"]
    assert o["agentes"] == ["director_arte", "redactor"]
    assert (o["desde"], o["hasta"]) == ("2026-12-01", "2026-12-03")
