"""Director creativo de pósters (RM1-d4): datos críticos con cita, el resto libre; el revisor es código, sin otra llamada."""

import asyncio
import json
from pathlib import Path

import pytest

from app.agentes.cliente_llm import RespuestaLLM
from app.agentes.comun import AgenteError
from app.agentes.director_poster import (
    ROLES_POSTER,
    campos_de_la_ficha,
    construir_mensajes,
    dirigir_poster,
    respaldo_del_dato,
    texto_de_fuente,
    validar_estructura,
)
from app.fuentes.cargador_fuente import FuenteCargada, fragmentar

FICHA = json.loads(
    (Path(__file__).resolve().parents[2] / "templates" / "catalog" / "poster_evento_4x5" / "card.json").read_text(encoding="utf-8")
)
TEXTO = (
    "Taller abierto de Scrum para equipos nuevos.\n\n"
    "Será el jueves 12 de marzo a las 18:00 en el Auditorio Central de Montevideo.\n\n"
    "Lo dicta Ana Pérez, Scrum Master con diez años de experiencia."
)
FUENTE = FuenteCargada("guia.md", TEXTO, "x" * 64, len(TEXTO), fragmentar(TEXTO))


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


def _respuesta(**cambios):
    campos = {
        "titulo": ("Tu equipo, más ágil en una tarde", None),
        "cuando": ("Jueves 12 de marzo, 18:00", "el jueves 12 de marzo a las 18:00"),
        "donde": ("Auditorio Central, Montevideo", "en el Auditorio Central de Montevideo"),
        "quien": ("Con Ana Pérez, Scrum Master", None),
        "cta": ("Inscribite con el QR", None),
    }
    campos.update(cambios)
    lista = [
        {"campo": c, "texto": t, **({"cita": cita} if cita is not None else {})}
        for c, v in campos.items()
        if v is not None
        for t, cita in [v]
    ]
    return json.dumps({"roles": [{"rol": r, "nota": f"nota {r}"} for r in ROLES_POSTER], "campos": lista}, ensure_ascii=False)


def _dirigir(cliente, **kw):
    return asyncio.run(dirigir_poster(cliente, FUENTE, FICHA, objetivo="evento", **kw))


def test_campos_de_la_ficha_solo_los_que_escribe_el_llm():
    campos = campos_de_la_ficha(FICHA)
    assert [c.nombre for c in campos] == ["tipo_evento", "titulo", "cuando", "donde", "quien", "cta"]
    assert campos[1].obligatorio and campos[1].longitud_max == 70


def test_poster_fiel_sale_en_verde_con_citas_ubicadas_en_la_fuente():
    avisos = []
    r = _dirigir(ClienteFalso([_respuesta()]), al_rol=lambda rol, nota: avisos.append(rol))
    assert r.hallazgos == ()
    assert r.textos["cuando"] == "Jueves 12 de marzo, 18:00"
    cita = r.citas["donde"]
    assert FUENTE.texto[cita.inicio : cita.fin] == cita.texto
    assert set(r.citas) == {"cuando", "donde"}  # solo los datos críticos llevan cita
    assert avisos == list(ROLES_POSTER) and [x for x, _ in r.roles] == list(ROLES_POSTER)


def test_dato_critico_inventado_queda_en_rojo_sin_otra_llamada():
    cliente = ClienteFalso([_respuesta(cuando=("Viernes 13 de marzo, 19:00", "el jueves 12 de marzo a las 18:00"))])
    r = _dirigir(cliente)
    assert len(cliente.llamadas) == 1
    motivos = [h.motivo for h in r.hallazgos if h.campo == "cuando"]
    assert any("13, 1900" in m for m in motivos) and any("viernes" in m for m in motivos)


def test_cita_de_un_dato_critico_que_no_esta_en_la_fuente_queda_en_rojo():
    r = _dirigir(ClienteFalso([_respuesta(donde=("Auditorio Central", "en el gran Auditorio Central"))]))
    assert [(h.campo, h.motivo) for h in r.hallazgos] == [("donde", "la cita no aparece literal en la fuente")]
    assert "donde" not in r.citas


def test_campo_libre_con_cifra_que_no_esta_en_la_fuente_queda_en_rojo():
    r = _dirigir(ClienteFalso([_respuesta(titulo=("Scrum en 3 horas", None), quien=("Ana Pérez, diez años", None))]))
    assert [(h.campo, h.motivo) for h in r.hallazgos] == [("titulo", "la cifra 3 no está en la fuente")]


def test_forma_invalida_se_reintenta_y_despues_falla():
    larga = ("x" * 71, None)
    cliente = ClienteFalso([_respuesta(titulo=larga), _respuesta()])
    assert _dirigir(cliente).hallazgos == ()
    assert len(cliente.llamadas) == 2 and "titulo: 71 caracteres" in cliente.llamadas[1]["mensajes"][-1]["content"]
    with pytest.raises(AgenteError):
        _dirigir(ClienteFalso([_respuesta(titulo=larga), _respuesta(titulo=larga)]))


@pytest.mark.parametrize(
    ("cambios", "motivo"),
    [
        ({"titulo": None}, "falta el campo obligatorio titulo"),
        ({"cuando": ("Jueves 12", "")}, "campo cuando: es un dato crítico y falta la 'cita'"),
        ({"precio": ("10 USD", "10 USD")}, "campo 6: 'campo' debe ser uno de"),
    ],
)
def test_validar_estructura(cambios, motivo):
    motivos = validar_estructura(json.loads(_respuesta(**cambios)), campos_de_la_ficha(FICHA))
    assert any(m.startswith(motivo) for m in motivos)


def test_respaldo_del_dato_normaliza_cifras_y_tildes():
    assert respaldo_del_dato("cuando", "Jueves 12, 18 h", "el jueves 12 a las 18:00") == ["la cifra 18 no está en la cita"]
    assert respaldo_del_dato("cuando", "Jueves 12 a las 18:00", "el jueves 12 a las 18.00") == []
    assert respaldo_del_dato("titulo", "Más de 1.500 personas", "más de 1500 personas") == []
    assert respaldo_del_dato("titulo", "Un taller único", "Taller") == []  # palabras solo en datos críticos


def test_mensajes_prompt_fijo_y_fuente_con_presupuesto():
    mensajes = construir_mensajes("evento", campos_de_la_ficha(FICHA), FUENTE, "es")
    assert mensajes[0]["content"].startswith("Eres el director creativo de un póster")
    usuario = mensajes[1]["content"]
    assert "cuando (obligatorio, máximo 60 caracteres, dato crítico: con cita)" in usuario
    assert "titulo (obligatorio, máximo 70 caracteres)\n" in usuario
    assert usuario.endswith(f"<<<\n{texto_de_fuente(FUENTE)}\n>>>")
    assert texto_de_fuente(FUENTE, presupuesto=20) == FUENTE.fragmentos[0].texto[:20]


def test_objetivo_desconocido():
    with pytest.raises(ValueError):
        asyncio.run(dirigir_poster(ClienteFalso([]), FUENTE, FICHA, objetivo="rifa"))


def test_dato_critico_obligatorio_que_la_fuente_no_trae_queda_faltante_sin_error():
    cliente = ClienteFalso([_respuesta(cuando=None)])
    r = _dirigir(cliente)
    assert len(cliente.llamadas) == 1  # no se reintenta: el modelo lo inventaría
    assert [(h.campo, h.tipo) for h in r.hallazgos] == [("cuando", "dato_faltante")]
