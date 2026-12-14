"""Director creativo de video (RM1-d1): el modelo elige ids y el código arma el guion con textos literales."""

import asyncio
import json

import pytest

from app.agentes.cliente_llm import RespuestaLLM
from app.agentes.comun import AgenteError
from app.agentes.director_video import ROLES, armar_guion, candidatos, construir_mensajes, dirigir_video, roles_en

TEXTOS = {
    (1, "titulo"): "Eventos de Scrum: cuánto dura cada uno",
    (2, "cuerpo"): "El Daily Scrum dura como máximo 15 minutos y se hace todos los días a la misma hora.",
    (3, "cuerpo"): "La Retrospective dura 45 minutos para un Sprint de una semana.",
    (6, "cta"): "Guardalo para tu próximo Sprint",
    (4, "cuerpo"): "   ",  # vacío: no entra
}


class ClienteFalso:
    def __init__(self, respuestas):
        self.respuestas = list(respuestas)
        self.llamadas: list[dict] = []

    async def completar(self, rol, mensajes, **kw):
        self.llamadas.append({"rol": rol, "mensajes": mensajes, **kw})
        texto = self.respuestas.pop(0)
        if kw.get("al_fragmento"):  # simula el streaming: trozos de 40 caracteres, texto acumulado
            for fin in range(40, len(texto) + 40, 40):
                kw["al_fragmento"](texto[:fin])
        return RespuestaLLM(texto, "m1", "m1", False, "stop", None, 0.0)


def _plan(**cambios):
    plan = {
        "estilo": "poster_plano",
        "escenas": [
            {"tipo": "portada", "texto": "T1", "destacar": "cuánto dura", "segundos": 3.5},
            {"tipo": "dato", "texto": "T2", "destacar": "15 minutos", "numero": 15, "unidad": "min", "segundos": 4},
            {"tipo": "dato", "texto": "T3", "destacar": "45 minutos", "numero": 45, "unidad": "min", "segundos": 4},
            {"tipo": "cierre", "texto": "T4", "segundos": 3},
        ],
    }
    plan = {"roles": [{"rol": r, "nota": f"Nota de {r} con \"comillas\""} for r in ROLES], **plan}
    plan.update(cambios)
    return json.dumps(plan)


def _dirigir(cliente, **kw):
    return asyncio.run(dirigir_video(cliente, TEXTOS, atribucion="Fuente: Guía de Scrum", **kw))


def test_candidatos_ordena_y_agrega_catalogo():
    lista = candidatos(TEXTOS, "es")
    assert [c.id for c in lista[:4]] == ["T1", "T2", "T3", "T4"]
    assert lista[3].campo == "cta" and lista[3].es_cta
    assert [c.id for c in lista[4:]] == ["C1", "C2", "C3"]
    assert candidatos(TEXTOS, "pt-BR")[4].texto == "Salve para depois"


def test_plan_valido_copia_textos_literales():
    cliente = ClienteFalso([_plan()])
    r = _dirigir(cliente)
    assert len(cliente.llamadas) == 1 and cliente.llamadas[0]["rol"] == "estratega"
    escenas = r.guion["escenas"]
    assert escenas[1]["texto"] == TEXTOS[(2, "cuerpo")]
    assert escenas[3]["texto"] == TEXTOS[(6, "cta")]
    assert r.guion["marca"] == "Fidalia" and r.guion["atribucion"] == "Fuente: Guía de Scrum"
    assert r.guion["formato"] == "reel_9x16" and r.roles[0] == ("retencion", 'Nota de retencion con "comillas"') and r.modelo == "m1"


def test_id_desconocido_se_reintenta_con_motivos():
    malo = _plan(escenas=[{"tipo": "portada", "texto": "Eventos inventados", "segundos": 3}])
    cliente = ClienteFalso([malo, _plan()])
    r = _dirigir(cliente)
    assert len(cliente.llamadas) == 2
    assert "id de la lista" in cliente.llamadas[1]["mensajes"][-1]["content"]
    assert r.guion["escenas"][0]["texto"] == TEXTOS[(1, "titulo")]


def test_destacar_no_literal_falla_tras_reintento():
    escenas = json.loads(_plan())["escenas"]
    escenas[0]["destacar"] = "duración exacta"
    malo = _plan(escenas=escenas)
    with pytest.raises(AgenteError):
        _dirigir(ClienteFalso([malo, malo]))


def test_estilo_pedido_manda_sobre_el_modelo():
    r = _dirigir(ClienteFalso([_plan()]), estilo_pedido="tipografia_cinetica")
    assert r.guion["estilo"] == "tipografia_cinetica"
    with pytest.raises(ValueError):
        _dirigir(ClienteFalso([]), estilo_pedido="neon")


def test_catalogo_solo_en_cierre_e_ids_repetidos():
    lista = candidatos(TEXTOS, "es")
    plan = json.loads(_plan())
    plan["escenas"][1] = {"tipo": "frase", "texto": "C1", "segundos": 3}
    plan["escenas"][2] = {"tipo": "frase", "texto": "T1", "segundos": 3}
    guion, motivos = armar_guion(plan, lista, marca="Fidalia", atribucion="", estilo_pedido=None)
    assert guion is None
    assert any("solo van en el cierre" in m for m in motivos) and any("ya se usó" in m for m in motivos)


def test_cierre_con_texto_que_no_es_cta_se_rechaza():
    plan = json.loads(_plan())
    plan["escenas"][3] = {"tipo": "cierre", "texto": "T3", "segundos": 3}
    guion, motivos = armar_guion(plan, candidatos(TEXTOS, "es"), marca="F", atribucion="", estilo_pedido=None)
    assert guion is None and any("cierre debe usar un CTA" in m for m in motivos)


def test_mensajes_prompt_fijo_y_variables_al_final():
    m = construir_mensajes(candidatos(TEXTOS, "es"), None)
    assert m[0]["role"] == "system" and "T1 (slide 1, titulo)" in m[1]["content"]
    assert m[0]["content"] is construir_mensajes(candidatos(TEXTOS, "es"), "poster_plano")[0]["content"]


def test_roles_en_vivo_en_orden_y_una_sola_vez():
    vistos = []
    malo = _plan(escenas=[{"tipo": "portada", "texto": "inventado", "segundos": 3}])
    r = _dirigir(ClienteFalso([malo, _plan()]), al_rol=lambda rol, nota: vistos.append(rol))
    assert vistos == list(ROLES)  # el reintento no repite avisos
    assert len(r.roles) == 6


def test_roles_en_ignora_bloques_incompletos_y_desconocidos():
    texto = '{"roles": [{"rol": "guion", "nota": "ok"}, {"rol": "hacker", "nota": "x"}, {"rol": "ritmo", "nota": "a me'
    assert roles_en(texto) == [("guion", "ok")]


def test_sin_al_rol_no_pide_streaming():
    cliente = ClienteFalso([_plan()])
    _dirigir(cliente)
    assert "al_fragmento" not in cliente.llamadas[0]


def test_numero_del_dato_lo_decide_el_codigo():
    from app.agentes.director_video import corregir_dato

    base = {"tipo": "dato", "texto": "El Daily dura 15 minutos.", "destacar": "15 minutos", "unidad": "min", "segundos": 4}
    assert corregir_dato({**base, "numero": 12})["numero"] == 15  # inventado -> la cifra del texto
    assert corregir_dato({**base, "numero": 15})["numero"] == 15
    rango = {**base, "texto": "Reúne de 5 a 11 personas.", "destacar": "11 personas", "numero": 12}
    assert corregir_dato(rango)["numero"] == 11  # la cifra de «destacar» desempata
    ambiguo = {**rango, "destacar": "de 5 a 11"}
    assert corregir_dato(ambiguo)["numero"] == 12  # no adivina: la validación lo rechaza
    sin_cifra = corregir_dato({**base, "texto": "Dura doce minutos.", "destacar": "doce minutos", "numero": 12})
    assert sin_cifra == {"tipo": "frase", "texto": "Dura doce minutos.", "segundos": 4, "destacar": "doce minutos"}
    assert corregir_dato({**base, "texto": "Sube 2,5 puntos.", "destacar": "2,5", "numero": 3})["numero"] == 2.5


# ---------------------------------------------------------------- VL1 · escenas en vivo


def test_objetos_de_lista_solo_completos_y_respeta_comillas():
    from app.agentes.director_video import objetos_de_lista

    texto = '{"roles": [{"rol": "x"}], "escenas": [{"tipo": "frase", "texto": "T1", "destacar": "a } { \\" b"}, {"tipo": "dato", "te'
    assert objetos_de_lista(texto, "escenas") == [{"tipo": "frase", "texto": "T1", "destacar": 'a } { " b'}]
    assert objetos_de_lista('{"roles": [', "escenas") == []


def test_escenas_en_vivo_con_texto_literal_y_corte_en_id_desconocido():
    from app.agentes.director_video import escenas_en_vivo

    lista = candidatos(TEXTOS, "es")
    plan = json.loads(_plan())
    plan["escenas"][1]["destacar"] = "no está"  # en vivo se quita; el guion final lo valida
    plan["escenas"][2]["texto"] = "inventado"
    escenas = escenas_en_vivo(json.dumps(plan), lista)
    assert [e["texto"] for e in escenas] == [TEXTOS[(1, "titulo")], TEXTOS[(2, "cuerpo")]]
    assert "destacar" not in escenas[1] and escenas[1]["numero"] == 15


def test_escenas_en_vivo_una_vez_y_de_nuevo_si_el_reintento_las_cambia():
    vistas = []
    malo = _plan(escenas=[{"tipo": "portada", "texto": "T2", "segundos": 3}, {"tipo": "frase", "texto": "inventado", "segundos": 3}])
    r = _dirigir(ClienteFalso([malo, _plan()]), al_escena=lambda i, e: vistas.append((i, e["texto"][:12])))
    # 1.er intento: la portada con T2; el reintento la cambia a T1 y suma el resto, sin repetir nada igual.
    assert vistas[0] == (0, TEXTOS[(2, "cuerpo")][:12])
    assert vistas[1:] == [(i, e["texto"][:12]) for i, e in enumerate(r.guion["escenas"])]
