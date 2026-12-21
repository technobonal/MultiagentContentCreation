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
    # «12» no está escrito en «12.500»: es otro número.
    assert corregir_dato({**base, "texto": "Son 12.500 km.", "destacar": "12.500", "numero": 12})["numero"] == 12500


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


# ---------------------------------------------------------------- F2 · el Director elige las fotos

from app.agentes.director_video import escenas_en_vivo, fotos_candidatas  # noqa: E402
from app.runs.aprobacion import imagenes_vigentes  # noqa: E402

_SRC = lambda ref: f"/api/runs/run_f2/imagenes/{ref}"  # noqa: E731
FOTOS = fotos_candidatas({3: ("foto-2", "Tablero con post-its"), 1: ("foto-1", "Equipo reunido"), 2: ("foto-1", "Repetida")}, _SRC)


def _plan_con_fotos(*fotos):
    plan = json.loads(_plan())
    for escena, foto in zip(plan["escenas"], fotos):
        if foto is not None:
            escena["foto"] = foto
    return plan


def _armar(plan):
    return armar_guion(plan, candidatos(TEXTOS, "es"), marca="Fidalia", atribucion="", estilo_pedido=None, fotos=FOTOS)


def test_fotos_candidatas_en_orden_de_slide_y_sin_repetir():
    assert [(f.id, f.slide, f.alt) for f in FOTOS] == [("F1", 1, "Equipo reunido"), ("F2", 3, "Tablero con post-its")]
    assert FOTOS[1].src == "/api/runs/run_f2/imagenes/foto-2"


def test_imagenes_vigentes_la_ultima_por_campo_y_el_primer_campo_por_slide():
    def colocar(slide, campo, ref):
        return {"tipo": "colocar_imagen", "slide": slide, "payload": {"campo": campo, "referencia": ref, "texto_alternativo": ref.upper()}}

    eventos = [colocar(1, "imagen_a", "vieja"), colocar(1, "imagen_b", "otra"), colocar(1, "imagen_a", "nueva"), colocar(2, "imagen_a", "dos")]
    assert imagenes_vigentes(eventos) == {1: ("nueva", "NUEVA"), 2: ("dos", "DOS")}


def test_la_foto_elegida_lleva_la_ruta_real_y_su_alt():
    guion, motivos = _armar(_plan_con_fotos("F1", None, "F2"))
    assert motivos == []
    assert guion["escenas"][0]["imagen"] == {"src": "/api/runs/run_f2/imagenes/foto-1", "alt": "Equipo reunido"}
    assert "imagen" not in guion["escenas"][1]
    assert guion["escenas"][2]["imagen"]["alt"] == "Tablero con post-its"


@pytest.mark.parametrize(
    ("fotos", "motivo"),
    [
        (("F9",), "escena 1: 'foto' debe ser un id"),
        (("F1", "F1"), "escena 2: la foto F1 ya se usó"),
        ((None, None, None, "F1"), "escena 4: el cierre no lleva foto"),
    ],
)
def test_foto_desconocida_repetida_o_en_el_cierre_se_rechaza(fotos, motivo):
    guion, motivos = _armar(_plan_con_fotos(*fotos))
    assert guion is None and any(m.startswith(motivo) for m in motivos)


def test_mensajes_listan_las_fotos_o_dicen_ninguna():
    lista = candidatos(TEXTOS, "es")
    assert "Fotos del carrusel:\nF1 (slide 1): Equipo reunido\nF2 (slide 3): Tablero con post-its" in construir_mensajes(lista, None, FOTOS)[1]["content"]
    assert "Fotos del carrusel:\nninguna" in construir_mensajes(lista, None)[1]["content"]


def test_escenas_en_vivo_con_foto_sin_repetirla():
    texto = json.dumps(_plan_con_fotos("F1", "F1", "F7"))
    escenas = escenas_en_vivo(texto, candidatos(TEXTOS, "es"), FOTOS)
    assert escenas[0]["imagen"]["src"].endswith("foto-1")
    assert "imagen" not in escenas[1] and "imagen" not in escenas[2]


def test_dirigir_video_con_fotos_devuelve_el_guion_con_imagen():
    cliente = ClienteFalso([json.dumps(_plan_con_fotos("F2"))])
    r = _dirigir(cliente, fotos=FOTOS)
    assert r.guion["escenas"][0]["imagen"]["src"].endswith("foto-2")


# ---------------------------------------------------------------- DM1 · el Director elige la música

from app.agentes.director_video import lista_musica, musica_en  # noqa: E402


def test_la_musica_elegida_va_al_guion_y_una_inexistente_se_rechaza():
    plan = json.loads(_plan())
    guion, motivos = _armar({**plan, "musica": "sambarama"})
    assert motivos == [] and guion["musica"] == {"pista": "sambarama"}
    guion, _ = _armar({**plan, "musica": ""})
    assert "musica" not in guion
    guion, motivos = _armar({**plan, "musica": "cumbia-inventada"})
    assert guion is None and any("'musica'" in m for m in motivos)


def test_la_biblioteca_va_primero_en_el_mensaje_por_el_cache():
    usuario = construir_mensajes(candidatos(TEXTOS, "es"), None)[1]["content"]
    assert usuario.startswith("Música disponible:\nfunky-pop (energia, 123 BPM): Funky Pop\n")
    assert len(lista_musica().splitlines()) == 20


def test_musica_en_vivo_solo_completa_y_de_la_biblioteca():
    assert musica_en('{"escenas": [], "musica": "funky-p') is None
    assert musica_en('{"escenas": [], "musica": "funky-pop"') == "funky-pop"
    assert musica_en('{"musica": "no-existe"}') is None


def test_dirigir_video_avisa_la_musica_una_vez():
    avisos = []
    cliente = ClienteFalso([json.dumps({**json.loads(_plan()), "musica": "retro-synths"})])
    r = _dirigir(cliente, al_musica=avisos.append)
    assert avisos == ["retro-synths"] and r.guion["musica"] == {"pista": "retro-synths"}


# c5-8b · Ritmo de Reel: el mínimo del contrato baja a 1,5 s y el Director acota en vez de fallar.
def test_segundos_fuera_de_rango_se_acotan_y_sin_dato_son_2():
    escenas = json.loads(_plan())["escenas"]
    escenas[0]["segundos"] = 0.5
    escenas[1]["segundos"] = 12
    del escenas[3]["segundos"]
    r = _dirigir(ClienteFalso([_plan(escenas=escenas)]))
    assert [e["segundos"] for e in r.guion["escenas"]] == [1.5, 8, 4, 2]


def test_el_contrato_acepta_escenas_de_1_5_s_y_no_menos():
    from app.video.guion import validar_guion

    r = _dirigir(ClienteFalso([_plan()]))
    guion = {**r.guion, "escenas": [{**e, "segundos": 1.5 if e["tipo"] != "dato" else 2} for e in r.guion["escenas"]]}
    assert validar_guion(guion) == []
    guion["escenas"][0]["segundos"] = 1.4
    assert validar_guion(guion) != []
