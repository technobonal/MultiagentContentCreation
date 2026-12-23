"""Slides especiales (moldes) y efectos de texto: elección, ficha resultante, guías y payload válido."""
import json
from pathlib import Path

import pytest

from app.events.validador import comprobar_evento
from app.moldes import (
    NO_APLICA, disponibles, elegir, ficha_con_moldes, guia_estratega, guia_redactor, motivo_no_sirve,
    payload_moldes, unir_campos, unir_textos,
)
from app.variantes import SIN_EFECTO, elegir_efecto, payload_con_variante

CATALOGO = Path(__file__).resolve().parents[2] / "templates" / "catalog"
FICHAS = {
    nombre: json.loads((CATALOGO / f"ig_carrusel_pasos_{nombre}_6slides" / "card.json").read_text(encoding="utf-8"))
    for nombre in ("oscuro", "capsula", "geometrica")
}
FICHA = FICHAS["oscuro"]


def test_unir_campos_junta_el_numero_con_su_titulo_y_cada_lado_con_su_texto():
    unidos = unir_campos({"numero": "15", "titulo": "minutos", "lado_a": "Scrum", "texto_a": "fijo",
                          "lado_b": "Kanban", "texto_b": "continuo", "cuerpo": "x"})
    assert unidos == {"titulo": "15 minutos", "texto_a": "Scrum: fijo", "texto_b": "Kanban: continuo", "cuerpo": "x"}
    assert unir_campos({"titulo": "a", "cuerpo": "b"}) == {"titulo": "a", "cuerpo": "b"}


def test_unir_textos_trabaja_por_slide():
    textos = {(3, "numero"): "15", (3, "titulo"): "minutos", (4, "titulo"): "otro"}
    assert unir_textos(textos) == {(3, "titulo"): "15 minutos", (4, "titulo"): "otro"}


@pytest.mark.parametrize("nombre", FICHAS)
def test_las_fichas_ofrecen_los_tres_moldes_y_los_doce_efectos(nombre):
    ficha = FICHAS[nombre]
    extra = {"carta": [3, 4]} if nombre == "oscuro" else {}  # la carta coleccionable, por ahora solo en Oscuro
    assert disponibles(ficha, None) == {"dato": [3, 4], "comparacion": [3, 4], "lista": [3, 4], **extra}
    assert {e["id"] for e in ficha["efectos"]} == {"marcador", "bloque3d", "corte", "trama", "holografico", "aurora", "neon", "purpurina", "galaxia", "lava", "liquido", "inflado", "peluche", "gelatina", "eclipse"}


def test_disponibles_respeta_lo_permitido_y_los_slides_con_foto():
    assert disponibles(FICHA, ["lista"]) == {"lista": [3, 4]}
    assert disponibles(FICHA, []) == {}
    assert disponibles(FICHA, None, ocupados=[3]) == {"dato": [4], "comparacion": [4], "lista": [4], "carta": [4]}
    assert disponibles({"slides": []}, None) == {}


def test_guia_estratega_vacia_sin_moldes_y_con_slides_si_hay():
    assert guia_estratega({}) == ""
    assert '"dato" (slides 3, 4)' in guia_estratega({"dato": [3, 4]})


def test_elegir_descarta_lo_invalido_lo_repetido_y_el_dato_sin_cifra():
    posibles = {"dato": [3, 4], "lista": [3, 4]}
    textos = {3: "Dura 15 minutos.", 4: "sin cifras"}
    assert elegir({3: "dato", 4: "dato"}, posibles, textos) == {3: "dato"}
    assert elegir({4: "dato"}, posibles, textos) == {}
    assert elegir({2: "lista", 3: "inventado", 4: 7}, posibles, textos) == {}
    assert elegir({3: "lista", 4: "comparacion"}, posibles, textos) == {3: "lista"}


def test_ficha_con_moldes_cambia_campos_y_fondo_sin_tocar_la_original():
    assert ficha_con_moldes(FICHA, {}) is FICHA
    nueva = ficha_con_moldes(FICHA, {3: "lista"})
    slide = next(s for s in nueva["slides"] if s["numero"] == 3)
    molde = next(m for m in FICHA["moldes"] if m["id"] == "lista")
    assert slide["molde"] == "lista" and slide["campos"] == molde["campos"] and slide["fondo"] == molde["fondo"]
    assert all("molde" not in s for s in FICHA["slides"])


def test_guia_redactor_solo_deja_renunciar_al_molde_en_el_primer_borrador():
    assert guia_redactor({"numero": 3}) == ""
    primera = guia_redactor({"molde": "dato"})
    assert NO_APLICA in primera
    assert NO_APLICA not in guia_redactor({"molde": "dato"}, corrigiendo=True)


def test_motivo_no_sirve():
    dato = {"molde": "dato"}
    assert motivo_no_sirve(dato, {"numero": "15", "titulo": "min"}, "Dura 15 minutos") is None
    assert motivo_no_sirve(dato, {"numero": "20", "titulo": "min"}, "Dura 15 minutos") == "la cifra no está en los fragmentos"
    assert motivo_no_sirve(dato, {"numero": "mucho"}, "15") == "la cifra no está en los fragmentos"
    assert motivo_no_sirve({"molde": "lista"}, {"punto_1": "No aplica."}, "") == "los fragmentos no alcanzan para llenarlo"
    assert motivo_no_sirve({"molde": "lista"}, {"punto_1": "a"}, "") is None


def test_elegir_efecto():
    assert elegir_efecto(FICHA, "run_x", SIN_EFECTO) is None
    assert elegir_efecto({"slides": []}, "run_x") is None
    forzado = elegir_efecto(FICHA, "run_x", "corte")
    assert forzado.id == "corte" and forzado.forzada
    sorteado = elegir_efecto(FICHA, "run_x")
    assert sorteado == elegir_efecto(FICHA, "run_x") and not sorteado.forzada


def test_payload_con_moldes_y_efecto_es_un_evento_valido():
    assert payload_moldes({}) == {}
    base = {"plantilla_id": FICHA["id"], "modo": "auto",
            "motivo": "Elegida", "confianza": 0.9}
    payload = {**payload_con_variante(base, None, efecto=elegir_efecto(FICHA, "run_x", "trama")),
               **payload_moldes({4: "dato", 3: "lista"})}
    assert payload["moldes"] == [{"slide": 3, "molde": "lista"}, {"slide": 4, "molde": "dato"}]
    assert payload["efecto"] == "trama"
    assert comprobar_evento({"version": "0.1", "run_id": "run_prueba_0001", "seq": 1,
                             "timestamp": "2026-12-21T12:00:00.000+00:00", "origen": "real", "agente": "director_arte", "tipo": "plantilla_elegida", "payload": payload}) == []


def test_la_carta_coleccionable_tiene_guias_y_su_dibujo_trae_los_campos_y_el_numero():
    assert '"carta" (slides 3, 4)' in guia_estratega({"carta": [3, 4]})
    slide = ficha_con_moldes(FICHA, {3: "carta"})["slides"][2]
    assert [c["nombre"] for c in slide["campos"]] == ["{{titulo}}", "{{rasgo_1}}", "{{rasgo_2}}", "{{rasgo_3}}", "{{cuerpo}}"]
    assert "carta coleccionable" in guia_redactor(slide)
    svg = (CATALOGO / "ig_carrusel_pasos_oscuro_6slides" / "template.svg").read_text(encoding="utf-8")
    dibujo = svg[svg.index('data-molde="carta"'):]
    assert all(f'data-campo="{c}"' in dibujo for c in ("{{titulo}}", "{{rasgo_1}}", "{{rasgo_2}}", "{{rasgo_3}}", "{{cuerpo}}"))
    assert "data-carta-numero" in dibujo  # el «3/6» lo pone el lienzo, nunca el LLM
