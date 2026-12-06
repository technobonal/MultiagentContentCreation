"""Tests de A6.1: destilar lecciones de rechazos/excepciones, cargar/guardar y armar el bloque del prompt."""

import pytest

from app.agentes.lecciones import (
    TEXTO_MAX,
    CupoLleno,
    Leccion,
    aprobadas_de,
    bloque_prompt,
    bloques_por_agente,
    candidatas,
    cargar,
    decidir,
    destilar,
    guardar,
    reconciliar,
)


def _reg(**extra):
    base = {"tipo": "rechazo", "run_id": "r1", "fecha": "2026-11-30T10:00:00-03:00", "motivo": "Inventó un dato"}
    return {**base, **extra}


def test_destila_un_rechazo_con_responsable_y_esperado():
    lec = destilar(_reg(responsable="redactor", esperado="Citar la fuente"))
    assert lec == Leccion(
        agente="redactor",
        texto="Inventó un dato → se esperaba: Citar la fuente",
        origen="r1",
        fecha="2026-11-30T10:00:00-03:00",
        evidencia="Rechazo del run r1",
    )
    assert lec.estado == "candidata"


def test_un_rechazo_sin_responsable_no_se_puede_atribuir():
    assert destilar(_reg(responsable=None)) is None
    assert destilar(_reg(responsable="desconocido")) is None


def test_una_excepcion_sin_responsable_culpa_al_revisor():
    # Aprobar con el semáforo en rojo enseña al revisor: marcó algo que una persona dio por bueno.
    lec = destilar(_reg(tipo="excepcion", responsable=None, motivo="Rojo por paráfrasis correcta"))
    assert lec is not None and lec.agente == "revisor"


def test_sin_motivo_no_hay_leccion():
    assert destilar(_reg(motivo="")) is None


def test_recorta_textos_largos_sin_cortar_palabra():
    lec = destilar(_reg(responsable="estratega", motivo="palabra " * 60))
    assert lec is not None
    assert len(lec.texto) <= TEXTO_MAX + 1  # el "…" final
    assert lec.texto.endswith("…")
    assert "palabr…" not in lec.texto  # no corta una palabra por la mitad


def test_candidatas_sin_repetir_misma_agente_y_texto():
    regs = [
        _reg(responsable="redactor", motivo="Mismo   error"),
        _reg(responsable="redactor", motivo="mismo error"),  # igual salvo espacios/mayúsculas
        _reg(responsable="revisor", motivo="Mismo error"),  # otro agente: sí entra
        _reg(responsable=None),  # no atribuible: fuera
    ]
    lecs = candidatas(regs)
    assert len(lecs) == 2
    assert {l.agente for l in lecs} == {"redactor", "revisor"}


def test_aprobadas_de_filtra_por_agente_estado_y_tope_mas_nuevas_primero():
    lecs = [
        Leccion("redactor", "vieja", "r", "2026-11-01", "aprobada"),
        Leccion("redactor", "nueva", "r", "2026-11-20", "aprobada"),
        Leccion("redactor", "candidata", "r", "2026-11-25", "candidata"),  # no aprobada: fuera
        Leccion("revisor", "otra", "r", "2026-11-22", "aprobada"),  # otro agente: fuera
    ]
    assert aprobadas_de(lecs, "redactor", tope=5) == ["nueva", "vieja"]
    assert aprobadas_de(lecs, "redactor", tope=1) == ["nueva"]
    assert aprobadas_de(lecs, "redactor", tope=0) == []


def test_bloque_prompt_vacio_y_con_textos():
    assert bloque_prompt([]) == ""
    bloque = bloque_prompt(["No inventes cifras", "Citá siempre"])
    assert "- No inventes cifras" in bloque and "- Citá siempre" in bloque
    assert bloque.startswith("\n")  # se pega al final del mensaje de usuario


def test_cargar_y_guardar_ida_y_vuelta(tmp_path):
    ruta = tmp_path / "sub" / "lecciones.json"  # la carpeta no existe aún
    originales = [
        Leccion("redactor", "No inventes", "r1", "2026-11-30", "aprobada"),
        Leccion("revisor", "Cita literal", "r2", "2026-11-29", "candidata"),
    ]
    guardar(ruta, originales)
    assert cargar(ruta) == originales


def test_cargar_sin_archivo_devuelve_vacio_y_descarta_malformados(tmp_path):
    assert cargar(tmp_path / "no_existe.json") == []
    ruta = tmp_path / "lecciones.json"
    ruta.write_text('[{"agente":"marciano","texto":"x"},{"agente":"redactor","texto":"ok"}]', encoding="utf-8")
    lecs = cargar(ruta)
    assert len(lecs) == 1 and lecs[0].agente == "redactor"
    assert lecs[0].estado == "candidata"  # estado ausente → candidata


# ---------------------------- A6.3a: reconciliar y decidir ----------------------------


def test_reconciliar_separa_pendientes_aprobadas_y_descartadas():
    regs = [
        _reg(responsable="redactor", motivo="Falta la fuente"),
        _reg(responsable="revisor", motivo="Cita mal copiada"),
        _reg(responsable="estratega", motivo="Brief sin gancho"),
    ]
    guardadas = [
        Leccion("redactor", "Falta la fuente", "r1", "f", "aprobada"),  # ya decidida: no es pendiente
        Leccion("revisor", "Cita mal copiada", "r1", "f", "descartada"),  # ya decidida: no es pendiente
    ]
    est = reconciliar(regs, guardadas)
    assert [l.agente for l in est.pendientes] == ["estratega"]  # solo la no decidida (C)
    assert [l.texto for l in est.aprobadas] == ["Falta la fuente"]
    assert [l.texto for l in est.descartadas] == ["Cita mal copiada"]


def test_decidir_aprueba_descarta_y_revoca_idempotente():
    base = [Leccion("redactor", "No inventes", "r1", "f", "candidata")]
    lec = base[0]
    aprob = decidir(base, lec, "aprobada", tope=5)
    assert len(aprob) == 1 and aprob[0].estado == "aprobada"
    # Volver a decidir la misma no duplica (idempotente por clave).
    desc = decidir(aprob, lec, "descartada", tope=5)
    assert len(desc) == 1 and desc[0].estado == "descartada"
    # Revocar ("candidata") la quita del store.
    assert decidir(desc, lec, "candidata", tope=5) == []


def test_decidir_respeta_el_tope_por_agente_al_aprobar():
    guardadas = [Leccion("redactor", f"l{i}", "r", "f", "aprobada") for i in range(5)]
    nueva = Leccion("redactor", "la sexta", "r", "f", "candidata")
    with pytest.raises(CupoLleno):
        decidir(guardadas, nueva, "aprobada", tope=5)
    # Descartar una de otro agente no libera cupo del redactor; descartar una del redactor sí.
    liberado = decidir(guardadas, guardadas[0], "descartada", tope=5)
    assert len(decidir(liberado, nueva, "aprobada", tope=5)) == 6  # 4 aprobadas + 1 descartada + la nueva


def test_decidir_estado_invalido():
    with pytest.raises(ValueError):
        decidir([], Leccion("redactor", "x", "r", "f"), "quizas", tope=5)


def test_bloques_por_agente_desde_disco(tmp_path):
    ruta = tmp_path / "lecciones.json"
    guardar(ruta, [
        Leccion("redactor", "No inventes cifras", "r", "2026-11-30", "aprobada"),
        Leccion("redactor", "candidata no viaja", "r", "2026-11-30", "candidata"),
    ])
    bloques = bloques_por_agente(ruta, tope=5)
    assert "No inventes cifras" in bloques["redactor"]
    assert "candidata no viaja" not in bloques["redactor"]
    assert bloques["estratega"] == "" and bloques["revisor"] == ""  # sin aprobadas → vacío


# ---------------------------------------------------------------- M3.6: lecciones desde los problemas

def _metrica(run_id, fecha, hallazgos=(), alertas=()):
    return {"run_id": run_id, "fecha": fecha, "hallazgos": list(hallazgos), "alertas_asesor": list(alertas)}


def _h(dimension="fidelidad", explicacion="La fuente no dice eso.", responsable="redactor"):
    return {"responsable": responsable, "dimension": dimension, "explicacion": explicacion}


def test_un_error_repetido_en_dos_runs_propone_la_regla_de_su_dimension():
    from app.agentes.lecciones import REGLAS_POR_DIMENSION, candidatas_de_problemas
    metricas = [
        _metrica("run_b", "2026-12-06T02:00", [_h(explicacion="No menciona Dubái.")]),
        _metrica("run_a", "2026-12-06T01:00", [_h(), _h()]),
    ]
    (lec,) = candidatas_de_problemas(metricas)
    assert (lec.agente, lec.texto, lec.origen) == ("redactor", REGLAS_POR_DIMENSION["fidelidad"], "run_b")
    assert lec.evidencia.startswith("3 hallazgos de «fidelidad» en 2 run(s)") and "No menciona Dubái." in lec.evidencia


def test_un_error_de_un_solo_run_todavia_no_es_leccion():
    from app.agentes.lecciones import candidatas_de_problemas
    assert candidatas_de_problemas([_metrica("run_a", "f", [_h(), _h()])]) == []


def test_las_alertas_del_asesor_ensenan_al_revisor():
    from app.agentes.lecciones import REGLA_ASESOR, candidatas_de_problemas
    alerta = {"slide": 2, "explicacion": "La fuente no da esa cifra.", "sugerencia": "reescribir"}
    (lec,) = candidatas_de_problemas([_metrica("run_a", "f", alertas=[alerta])])
    assert (lec.agente, lec.texto) == ("revisor", REGLA_ASESOR)


def test_dimension_sin_regla_propia_y_agente_desconocido():
    from app.agentes.lecciones import candidatas_de_problemas
    metricas = [_metrica(r, r, [_h("zona_segura"), _h(responsable="sistema")]) for r in ("r1", "r2")]
    (lec,) = candidatas_de_problemas(metricas)
    assert "zona_segura" in lec.texto and lec.agente == "redactor"


def test_reconciliar_suma_los_problemas_y_no_repite_lo_ya_decidido():
    from app.agentes.lecciones import REGLAS_POR_DIMENSION, Leccion, reconciliar
    metricas = [_metrica(r, r, [_h()]) for r in ("r1", "r2")]
    assert [p.texto for p in reconciliar([], [], metricas).pendientes] == [REGLAS_POR_DIMENSION["fidelidad"]]
    descartada = Leccion("redactor", REGLAS_POR_DIMENSION["fidelidad"], "r0", "f", "descartada")
    assert reconciliar([], [descartada], metricas).pendientes == []


def test_m36b_motivos_cortos_no_ensenan_y_el_informe_pegado_se_agrupa():
    from app.agentes.lecciones import REGLA_CITA_LITERAL, candidatas
    assert destilar(_reg(responsable="redactor", motivo="por qué")) is None
    pegados = [
        _reg(tipo="excepcion", motivo="No verificada (sin cita literal de la fuente): «Tu espacio, tus reglas»"),
        _reg(tipo="excepcion", motivo="Slide 4: rojo No verificada (sin cita literal de la fuente): «Otra»"),
    ]
    (lec,) = candidatas(pegados)
    assert (lec.agente, lec.texto) == ("revisor", REGLA_CITA_LITERAL)
    assert lec.evidencia.startswith("Excepción del run r1: No verificada")
