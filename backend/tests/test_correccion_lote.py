"""CR1 · Corrección en lote: varios slides marcados en UNA llamada del redactor.

Cubre `redactar_lote` (una llamada, fragmentos sin repetir, el slide que no cumple queda afuera), el corrector
(`anticipar` + `__call__` toma lo hecho en lote sin otra llamada; si el lote falla, vuelve al camino individual)
y el ciclo (llama a `anticipar` una vez por ronda, con todos los grupos, antes de corregir).
"""

import asyncio
import json
from types import SimpleNamespace

from app.agentes.adaptadores_ciclo import CorrectorCarrusel, EstadoCarrusel
from app.agentes.ciclo_correccion import HallazgoAbierto, Revision, ejecutar_ciclo
from app.agentes.cliente_llm import RespuestaLLM
from app.agentes.comun import AgenteError, cargar_prompt
from app.agentes.estratega import Brief
from app.agentes.redactor import PedidoLote, TextoSlide, redactar_lote

ENTRADA = {"destino": {"red": "instagram"}, "fuente": {"idioma_salida": "es"}}
P0 = "El Sprint dura un mes como máximo."
P1 = "El Daily Scrum dura 15 minutos."
P2 = "La Retrospective cierra el Sprint."
FRAGMENTOS = tuple(SimpleNamespace(indice=i, texto=t, inicio=0) for i, t in enumerate((P0, P1, P2)))
FUENTE = SimpleNamespace(fragmentos=FRAGMENTOS)


def _slide(numero, rol="desarrollo"):
    return {
        "numero": numero,
        "rol": rol,
        "campos": [{"nombre": "{{cuerpo}}", "tipo": "texto", "obligatorio": True, "origen_valor": "llm", "longitud_max": 80}],
    }


RESOLUCION = SimpleNamespace(num_slides=3, ficha={"tipo_mensaje": "lista_de_pasos", "slides": [_slide(1), _slide(2), _slide(3)]})
# El slide 2 y el 3 comparten el fragmento 1: en el lote debe ir una sola vez.
BRIEF = Brief(angulo="ángulo", tono="claro", fragmentos_por_slide={1: (0,), 2: (1,), 3: (1, 2)}, modelo="m", fallback=False)


class ClienteFalso:
    def __init__(self, respuestas):
        self.respuestas = list(respuestas)
        self.llamadas: list[dict] = []

    async def completar(self, rol, mensajes, **kw):
        self.llamadas.append({"rol": rol, "mensajes": mensajes, **kw})
        return RespuestaLLM(self.respuestas.pop(0), "m1", "m1", False, "stop", None, 0.0)


def _lote(*slides):
    return json.dumps({"slides": [{"numero": n, "campos": {"cuerpo": c}, "hechos": []} for n, c in slides]})


def _hallazgo(slide, hid="h1", seq=10):
    payload = {"hallazgo_id": hid, "gravedad": "mayor", "responsable": "redactor", "explicacion": "x", "accion": "y"}
    return HallazgoAbierto(hallazgo_id=hid, slide=slide, payload=payload, seq_abierto=seq)


# ---------------------------- redactar_lote ----------------------------

def test_lote_una_sola_llamada_con_el_mismo_prompt_y_fragmentos_sin_repetir():
    cliente = ClienteFalso([_lote((2, "El Daily dura 15 minutos."), (3, "La Retro cierra el Sprint."))])
    pedidos = [PedidoLote(2, ("corregí A",)), PedidoLote(3, ("corregí B",))]
    hechos = asyncio.run(redactar_lote(cliente, ENTRADA, RESOLUCION, FUENTE, BRIEF, pedidos))
    assert set(hechos) == {2, 3} and hechos[2].campos["cuerpo"] == "El Daily dura 15 minutos."
    assert len(cliente.llamadas) == 1
    sistema, usuario = (m["content"] for m in cliente.llamadas[0]["mensajes"])
    assert sistema == cargar_prompt("redactor")  # mismo prefijo que el camino individual: aprovecha el caché
    assert usuario.count(P1) == 1  # el fragmento compartido va una vez
    assert "corregí A" in usuario and "corregí B" in usuario


def test_lote_deja_afuera_el_slide_que_se_pasa_del_limite():
    cliente = ClienteFalso([_lote((2, "Corto."), (3, "x" * 200))])
    hechos = asyncio.run(redactar_lote(cliente, ENTRADA, RESOLUCION, FUENTE, BRIEF, [PedidoLote(2, ("a",)), PedidoLote(3, ("b",))]))
    assert set(hechos) == {2}  # el 3 vuelve al camino individual, que tiene su reintento


def test_lote_con_slides_faltantes_es_invalido():
    cliente = ClienteFalso([_lote((2, "Corto."))])
    try:
        asyncio.run(redactar_lote(cliente, ENTRADA, RESOLUCION, FUENTE, BRIEF, [PedidoLote(2, ("a",)), PedidoLote(3, ("b",))]))
    except AgenteError as exc:
        assert exc.codigo == "salida_invalida"
    else:
        raise AssertionError("debía rechazar un lote al que le falta un slide")


# ---------------------------- CorrectorCarrusel ----------------------------

def _texto(n, cuerpo):
    return TextoSlide(n, {"cuerpo": cuerpo}, (), "m1", False)


def _corrector(lote, individual, lote_max=3):
    return CorrectorCarrusel(None, ENTRADA, RESOLUCION, FUENTE, redactar=individual, redactar_en_lote=lote, lote_max=lote_max)


def _estado():
    return EstadoCarrusel({n: _texto(n, "viejo") for n in (1, 2, 3)}, BRIEF)


def test_corrector_usa_lo_anticipado_sin_otra_llamada():
    llamadas = {"lote": 0, "individual": 0}

    async def lote(*args, **kw):
        llamadas["lote"] += 1
        return {p.numero: _texto(p.numero, "nuevo") for p in args[5]}

    async def individual(*args, **kw):
        llamadas["individual"] += 1
        return _texto(args[5], "individual")

    corrector = _corrector(lote, individual)
    grupos = [("redactor", 2, [_hallazgo(2)]), ("redactor", 3, [_hallazgo(3, "h2", 11)])]
    estado = _estado()
    asyncio.run(corrector.anticipar(grupos, estado))
    for _, slide, lista in grupos:
        estado = asyncio.run(corrector("redactor", slide, lista, estado))
    assert llamadas == {"lote": 1, "individual": 0}
    assert estado.textos[2].campos["cuerpo"] == "nuevo" and estado.textos[3].campos["cuerpo"] == "nuevo"


def test_si_el_lote_falla_se_corrige_de_a_uno():
    async def lote(*args, **kw):
        raise AgenteError("salida_truncada", "cortada")

    async def individual(*args, **kw):
        return _texto(args[5], "individual")

    corrector = _corrector(lote, individual)
    grupos = [("redactor", 2, [_hallazgo(2)]), ("redactor", 3, [_hallazgo(3, "h2", 11)])]
    estado = _estado()
    asyncio.run(corrector.anticipar(grupos, estado))
    for _, slide, lista in grupos:
        estado = asyncio.run(corrector("redactor", slide, lista, estado))
    assert estado.textos[2].campos["cuerpo"] == "individual" and estado.textos[3].campos["cuerpo"] == "individual"


def test_con_lote_max_1_o_un_solo_slide_no_hay_lote():
    async def lote(*args, **kw):
        raise AssertionError("no debía pedirse un lote")

    grupos = [("redactor", 2, [_hallazgo(2)]), ("redactor", 3, [_hallazgo(3, "h2", 11)])]
    asyncio.run(_corrector(lote, None, lote_max=1).anticipar(grupos, _estado()))
    asyncio.run(_corrector(lote, None).anticipar(grupos[:1], _estado()))


# ---------------------------- ciclo ----------------------------

def test_el_ciclo_anticipa_una_vez_por_ronda_con_todos_los_grupos():
    vistos = []

    async def revisar(estado, alcance):
        if isinstance(estado, tuple):  # ya pasó por una corrección
            return Revision()
        return Revision(hallazgos=[
            {"slide": n, "payload": {"dimension": "fidelidad", "gravedad": "mayor", "responsable": "redactor", "evidencia": str(n)}}
            for n in (2, 3)
        ])

    async def anticipar(grupos, estado):
        vistos.append(sorted(slide for _, slide, _ in grupos))

    async def corregir(responsable, slide, lista, estado):
        return ("corregido", slide)  # un estado NUEVO por grupo (el mismo objeto significaría «sin cambios»)

    seq = {"n": 0}

    async def emitir(**kw):
        seq["n"] += 1
        return {"seq": seq["n"]}

    resultado = asyncio.run(ejecutar_ciclo("inicial", revisar=revisar, corregir=corregir, emitir=emitir, anticipar=anticipar))
    assert resultado.estado_final == "aprobado"
    assert vistos == [[2, 3]]  # una ronda de corrección, con los dos slides juntos
