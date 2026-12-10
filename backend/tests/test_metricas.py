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


def test_operativa_agrupa_las_etapas_por_tipo():
    """M2.3a: `redactor_slide_N` y `revisor_N` se suman como «redactor» y «revisor»."""
    from app.runs.orquestador_real import _Etapa, _Medidor

    medidor = _Medidor("r", cliente=None, reloj=lambda: 0.0)
    medidor.etapas = [
        _Etapa("estratega", 1.04, True, 1, 0.0, 900),
        _Etapa("redactor_slide_1", 2.0, True, 1, 0.5, 1200),
        _Etapa("redactor_slide_2", 3.0, True, 2, 1.0, 1300),
        _Etapa("revisor_1", 4.0, True, 1, 30.0, 2800, respaldo=1, tokens_cache=1500),
        _Etapa("revisor_2", 1.0, True, 2, 0.0, 700, respaldo=2, cortes_diarios=1),
    ]
    o = medidor.operativa(95.04)
    assert o["hasta_aprobacion_seg"] == 95.0 and o["tokens"] == 6900 and o["llamadas"] == 7
    assert o["espera_cupo_seg"] == 31.5
    assert o["etapas"]["redactor"] == {"seg": 5.0, "tokens": 2500, "tokens_cache": 0, "llamadas": 3,
                                        "espera_cupo_seg": 1.5, "respaldo": 0}
    # Caché de Groq (tanda K): parte de los tokens que no cuenta para el TPM.
    assert (o["tokens_cache"], o["etapas"]["revisor"]["tokens_cache"]) == (1500, 1500)
    # Modelo de respaldo y cortes por el límite diario: la señal de parar del tablero.
    assert (o["respaldo"], o["cortes_diarios"], o["etapas"]["revisor"]["respaldo"]) == (3, 1, 3)
    assert set(o["etapas"]) == {"estratega", "redactor", "revisor"}
    # La primera revisión queda aparte: lo demás del revisor es costo de las correcciones.
    assert o["etapas"]["revisor"]["tokens_primera"] == 2800
    assert "tokens_primera" not in o["etapas"]["redactor"]


def test_la_linea_de_un_run_real_trae_las_metricas_operativas():
    from app import config
    from app.runs.aprobacion import Decision, Rechazo
    from tests.test_orquestador_aprobacion import _correr_con_persona

    _correr_con_persona(lambda e: e.registrar_decision(Decision(rechazo=Rechazo("no"))))
    (linea,) = leer_metricas(config.METRICAS_ARCHIVO)
    o = linea["operativa"]
    assert o["hasta_aprobacion_seg"] >= 0 and {"estratega", "redactor"} <= set(o["etapas"])
    assert armar_metricas("r", "f", "t", [], "aprobada")["operativa"] is None  # sin medir: None, no {}


def test_cuenta_las_citas_descartadas_por_causa():
    from app.agentes.revisor_fidelidad import MOTIVO_CITA_FUERA, MOTIVO_CITA_NO_LITERAL

    def nv(slide, aid, motivo):
        return {"tipo": "verificacion_fidelidad", "slide": slide, "payload": {
            "afirmacion_id": aid, "clasificacion": "factual", "veredicto": "no_verificada", "motivo": motivo}}

    eventos = [nv(1, "a1", f"{MOTIVO_CITA_FUERA} x"), nv(2, "a2", f"{MOTIVO_CITA_NO_LITERAL} y"),
               nv(3, "a3", f"{MOTIVO_CITA_NO_LITERAL} z"), nv(4, "a4", "El modelo no dio un veredicto válido."),
               _verif(1, "a1", "respaldada")]  # a1 se re-verificó bien: ya no cuenta
    m = armar_metricas("r", "f", "t", eventos, "aprobada")
    assert m["citas_descartadas"] == 3 and m["citas_por_causa"] == {"llm": 2, "otra": 1}


def test_guarda_las_alertas_del_asesor():
    """M3.6: las alertas de la segunda opinión quedan en la línea del run para proponer lecciones."""
    asesoria = {"tipo": "asesoria", "payload": {"modelo": "m", "frases_revisadas": 3, "frases_totales": 3, "alertas": [
        {"slide": 2, "frase": "x", "explicacion": "No figura en la fuente.", "sugerencia": "quitar"}]}}
    m = armar_metricas("r", "f", "t", [*EVENTOS, asesoria], "aprobada")
    assert m["alertas_asesor"] == [{"slide": 2, "explicacion": "No figura en la fuente.", "sugerencia": "quitar"}]
    assert armar_metricas("r", "f", "t", EVENTOS, "aprobada")["alertas_asesor"] == []


def test_hallazgo_guarda_la_frase_juzgada():
    """A3c-1: la evidencia (la frase) queda en la métrica para diagnosticar rechazos injustos."""
    ev = _hallazgo(2, "h9")
    ev["payload"]["evidencia"] = "Mais espaço para a vida que você quer."
    m = armar_metricas("run_x", "f.pdf", "tpl", [ev], "aprobada")
    assert m["hallazgos"][0]["evidencia"] == "Mais espaço para a vida que você quer."
