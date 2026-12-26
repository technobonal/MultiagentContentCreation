"""Director del Reel (PO1-c5, c5-8a): UN agente escribe las escenas desde la fuente; el revisor es código."""

import asyncio
import json

import pytest

from app.agentes.cliente_llm import RespuestaLLM
from app.agentes.comun import AgenteError
from app.agentes.director_reel import construir_mensajes, dirigir_reel, segundos_para_leer
from app.fuentes.cargador_fuente import FuenteCargada, fragmentar
from app.video.guion import pistas_de_la_biblioteca, validar_guion

TEXTO = (
    "El Daily Scrum es un evento de 15 minutos para los Developers del Scrum Team.\n\n"
    "La Sprint Review dura como máximo cuatro horas para un Sprint de un mes.\n\n"
    "Scrum se basa en el empirismo: transparencia, inspección y adaptación."
)
FUENTE = FuenteCargada("guia.md", TEXTO, "a" * 64, len(TEXTO), fragmentar(TEXTO))
PISTA = sorted(pistas_de_la_biblioteca())[0]


class ClienteFalso:
    def __init__(self, respuestas):
        self.respuestas = list(respuestas)
        self.llamadas: list[dict] = []

    async def completar(self, rol, mensajes, **kw):
        self.llamadas.append({"rol": rol, "mensajes": mensajes, **kw})
        texto = self.respuestas.pop(0)
        if kw.get("al_fragmento"):
            for fin in range(40, len(texto) + 40, 40):
                kw["al_fragmento"](texto[:fin])
        return RespuestaLLM(texto, "m1", "m1", False, "stop", None, 0.0)


ROLES = ["retencion", "guion", "motion", "ritmo", "plataforma", "accesibilidad"]


def _respuesta(escenas=None, **extra):
    escenas = escenas or [
        {"tipo": "portada", "texto": "Scrum en 15 segundos", "destacar": "15 segundos"},
        {"tipo": "dato", "texto": "El Daily dura 15 minutos", "destacar": "15 minutos", "numero": 15, "unidad": "min",
         "cita": "un evento de 15 minutos"},
        {"tipo": "frase", "texto": "Todo se basa en el empirismo", "destacar": "empirismo",
         "cita": "Scrum se basa en el empirismo"},
        {"tipo": "cierre", "texto": "Guárdalo para tu equipo"},
    ]
    return json.dumps({"roles": [{"rol": r, "nota": f"Nota {r}"} for r in ROLES], "escenas": escenas,
                       "musica": PISTA, **extra})


def _dirigir(cliente, **kw):
    return asyncio.run(dirigir_reel(cliente, FUENTE, atribucion="Fuente: Guía de Scrum", **kw))


def test_una_llamada_guion_valido_con_citas_y_segundos_por_codigo():
    cliente = ClienteFalso([_respuesta()])
    roles, musicas = [], []
    r = _dirigir(cliente, al_rol=lambda rol, nota: roles.append(rol), al_musica=musicas.append)
    assert len(cliente.llamadas) == 1
    assert validar_guion(r.guion) == [] and r.hallazgos == ()
    assert [e["tipo"] for e in r.guion["escenas"]] == ["portada", "dato", "frase", "cierre"]
    assert r.guion["escenas"][1]["segundos"] == 2.5 and r.guion["escenas"][-1]["segundos"] == 2.5
    assert r.guion["musica"] == {"pista": PISTA} and musicas == [PISTA]
    assert set(r.citas) == {2, 3} and r.citas[2].texto == "un evento de 15 minutos"
    assert roles == ROLES and [x[0] for x in r.roles] == ROLES
    assert r.guion["marca"] == "Fidalia" and r.guion["atribucion"] == "Fuente: Guía de Scrum"


def test_la_musica_de_la_persona_manda_y_no_se_ofrece_la_lista():
    otra = sorted(pistas_de_la_biblioteca())[-1]
    cliente = ClienteFalso([_respuesta()])
    r = _dirigir(cliente, pista=otra)
    assert r.guion["musica"] == {"pista": otra}
    assert "no la cambies" in cliente.llamadas[0]["mensajes"][1]["content"]


def test_forma_invalida_se_reintenta_una_vez_y_despues_falla():
    larga = {"tipo": "portada", "texto": "Una portada que tiene muchas más palabras de las que se pueden leer"}
    malas = _respuesta([larga, {"tipo": "cierre", "texto": "Guárdalo"}])
    cliente = ClienteFalso([malas, _respuesta()])
    assert _dirigir(cliente).hallazgos == () and len(cliente.llamadas) == 2
    with pytest.raises(AgenteError):
        _dirigir(ClienteFalso([malas, malas]))


def test_un_dato_sin_cita_es_forma_y_se_reintenta():
    sin_cita = json.loads(_respuesta())["escenas"]
    del sin_cita[1]["cita"]
    cliente = ClienteFalso([_respuesta(sin_cita), _respuesta()])
    _dirigir(cliente)
    assert "cita" in cliente.llamadas[1]["mensajes"][-1]["content"]


def test_el_ultimo_intento_es_tolerante_lo_que_falta_queda_en_rojo_y_el_run_no_se_cae():
    escenas = json.loads(_respuesta())["escenas"]
    del escenas[1]["cita"]
    escenas[2]["destacar"] = "no está en el texto"  # se quita por código en vez de rechazar
    malas = _respuesta(escenas)
    r = _dirigir(ClienteFalso([malas, malas, malas]))  # forma, reintento (tolerante) y la corrección dirigida
    assert [(h.campo, h.tipo) for h in r.hallazgos] == [("escena 2", "cita_no_literal")]
    assert "destacar" not in r.guion["escenas"][2] and validar_guion(r.guion) == []


def test_escenas_repetidas_se_devuelven_al_modelo():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[2] = {**escenas[1]}
    cliente = ClienteFalso([_respuesta(escenas), _respuesta()])
    _dirigir(cliente)
    assert "repite el texto" in cliente.llamadas[1]["mensajes"][-1]["content"]


def test_cita_no_literal_y_cifra_que_la_cita_no_trae_quedan_en_rojo():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[1]["cita"] = "un evento de quince minutos"  # no está literal
    escenas[2] = {"tipo": "dato", "texto": "La Review dura 4 horas", "destacar": "4 horas", "numero": 4, "unidad": "h",
                  "cita": "dura como máximo cuatro horas"}  # el 4 no está en la cita
    cliente = ClienteFalso([_respuesta(escenas), _respuesta(escenas)])  # la corrección no mejora: quedan los rojos
    r = _dirigir(cliente)
    assert [(h.campo, h.tipo) for h in r.hallazgos] == [("escena 2", "cita_no_literal"), ("escena 3", "dato_no_respaldado")]
    assert set(r.citas) == {3} and len(cliente.llamadas) == 2
    assert "escena 2: la cita no aparece literal" in cliente.llamadas[1]["mensajes"][-1]["content"]


def test_la_correccion_dirigida_gana_si_deja_menos_rojos_y_si_falla_queda_la_primera():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[1]["cita"] = "un evento de quince minutos"
    r = _dirigir(ClienteFalso([_respuesta(escenas), _respuesta()]))
    assert r.hallazgos == () and set(r.citas) == {2, 3}
    r = _dirigir(ClienteFalso([_respuesta(escenas), "no es json"]))  # la corrección falla: no se cae el run
    assert [h.campo for h in r.hallazgos] == ["escena 2"]


def test_cifra_inventada_en_la_portada_es_hallazgo():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[0] = {"tipo": "portada", "texto": "Scrum en 99 segundos", "destacar": "Scrum"}
    r = _dirigir(ClienteFalso([_respuesta(escenas), _respuesta(escenas)]))
    assert [(h.campo, h.tipo) for h in r.hallazgos] == [("escena 1", "cifra_sin_fuente")]


def test_mensajes_fijos_primero_y_ritmo_de_lectura():
    a = construir_mensajes(FUENTE, "es", "poster_plano", None)
    b = construir_mensajes(FUENTE, "pt-BR", "tipografia_cinetica", PISTA)
    assert a[0] == b[0] and "Empirismo" not in a[0]["content"] and "empirismo" in a[1]["content"]
    assert segundos_para_leer("Corto") == 1.5 and segundos_para_leer(" ".join(["x"] * 40)) == 4


def test_un_dato_con_varias_cifras_y_ninguna_unica_pasa_a_frase_en_vez_de_caer():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[1] = {"tipo": "dato", "texto": "La Review: de 1 a 4 horas", "destacar": "1 a 4 horas", "numero": None,
                  "unidad": "h", "cita": "dura como máximo cuatro horas"}
    r = _dirigir(ClienteFalso([_respuesta(escenas)] * 3))
    assert r.guion["escenas"][1]["tipo"] == "frase" and "numero" not in r.guion["escenas"][1]
    assert validar_guion(r.guion) == []


def test_el_tipo_de_publicacion_va_en_el_pedido_y_no_toca_el_prompt_fijo():
    sin = construir_mensajes(FUENTE, "es", "zine", None)
    con = construir_mensajes(FUENTE, "es", "zine", None, "infantil")
    assert sin[0] == con[0]  # el prefijo del caché no cambia
    assert "Tipo de publicación" not in sin[1]["content"] and "infantil" in con[1]["content"]
