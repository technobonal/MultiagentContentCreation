"""Métricas por run (plan M1): se calculan de los eventos, por código."""

from app.runs.metricas import armar_metricas, guardar_metricas, leer_metricas


def _hallazgo(slide, hid, responsable="redactor", dimension="fidelidad", gravedad="mayor"):
    return {"tipo": "hallazgo_abierto", "slide": slide, "payload": {
        "hallazgo_id": hid, "dimension": dimension, "gravedad": gravedad, "evidencia": "x",
        "explicacion": f"explica {hid}", "accion": "y", "responsable": responsable}}


def _corregido(slide, hid, resultado):
    return {"tipo": "hallazgo_corregido", "slide": slide, "payload": {"hallazgo_id": hid, "resultado": resultado}}


def _verif(slide, aid, veredicto):
    return {"tipo": "verificacion_fidelidad", "slide": slide, "payload": {
        "afirmacion_id": aid, "clasificacion": "factual", "veredicto": veredicto}}


EVENTOS = [
    _verif(2, "a1", "no_verificada"),
    _verif(2, "a1", "respaldada"),  # la última manda: ya no cuenta como descartada
    _verif(3, "a2", "no_verificada"),
    _hallazgo(3, "h1"),
    _hallazgo(4, "h2", responsable="director_arte", dimension="contraste", gravedad="menor"),
    _corregido(3, "h1", "persiste"),
    _corregido(3, "h1", "corregido"),
    _corregido(4, "h2", "persiste"),
    {"tipo": "aprobada", "payload": {"decision": "aprobada", "excepcion": {"motivo": "m", "slides_en_rojo": [4]}}},
]


def test_cuenta_hallazgos_por_agente_y_como_terminaron():
    m = armar_metricas("run_x", "f.pdf", "tpl", EVENTOS, "aprobada_sin_visto_bueno", reverificaciones=1)
    assert m["hallazgos_total"] == 2 and m["hallazgos_abiertos"] == 1
    assert m["por_responsable"] == {"redactor": 1, "director_arte": 1}
    assert m["por_dimension"] == {"fidelidad": 1, "contraste": 1}
    assert m["intentos_correccion"] == 3 and m["reverificaciones"] == 1
    h1, h2 = m["hallazgos"]
    assert (h1["estado"], h1["intentos"], h1["explicacion"]) == ("corregido", 2, "explica h1")
    assert (h2["estado"], h2["slide"]) == ("abierto", 4)


def test_citas_descartadas_y_decision():
    m = armar_metricas("run_x", "f.pdf", "tpl", EVENTOS, "aprobada_sin_visto_bueno")
    assert m["citas_descartadas"] == 1
    assert m["veredictos"] == {"respaldada": 1, "no_verificada": 1}
    assert m["decision"] == {"tipo": "excepcion", "slides_en_rojo": [4]}
    rechazo = [{"tipo": "rechazada", "slide": 2, "payload": {"decision": "rechazada", "motivo": "m",
                                                             "responsable": "redactor"}}]
    assert armar_metricas("r", "f", "t", rechazo, "rechazada")["decision"] == {
        "tipo": "rechazada", "responsable": "redactor", "slide": 2}
    assert armar_metricas("r", "f", "t", [], "requiere_humano")["decision"] is None


def test_al_cerrar_un_run_real_queda_una_linea_con_sus_metricas():
    from app import config
    from app.runs.aprobacion import Decision, Rechazo
    from tests.test_orquestador_aprobacion import _correr_con_persona

    ejecucion = _correr_con_persona(lambda e: e.registrar_decision(
        Decision(rechazo=Rechazo("no sirve", "redactor", 2))))
    (linea,) = leer_metricas(config.METRICAS_ARCHIVO)
    assert linea["run_id"] == ejecucion.run_id and linea["estado_final"] == "rechazada"
    assert linea["decision"] == {"tipo": "rechazada", "responsable": "redactor", "slide": 2}
    assert linea["fuente"] == ejecucion.entrada["fuente"].get("referencia", "")  # la entrada de prueba no trae archivo
    assert linea["sello"]["afirmaciones_totales"] >= 0 and isinstance(linea["hallazgos"], list)


def test_guarda_y_lee_una_linea_por_run(tmp_path):
    ruta = tmp_path / "datos" / "metricas_runs.jsonl"
    assert leer_metricas(ruta) == []
    guardar_metricas(ruta, armar_metricas("run_a", "f", "t", EVENTOS, "aprobada"))
    guardar_metricas(ruta, armar_metricas("run_b", "f", "t", [], "aprobada"))
    assert [m["run_id"] for m in leer_metricas(ruta)] == ["run_a", "run_b"]
