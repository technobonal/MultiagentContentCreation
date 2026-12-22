"""Escalera de corrección (2026-12-22): «Que lo corrija el agente» siempre termina con el slide arreglado.

Escalón 1 reescritura normal, 2 reescritura estricta, 3 red de seguridad por código (sin LLM). Sin red ni servidor.
"""

import asyncio
from types import SimpleNamespace

from app.agentes.adaptadores_ciclo import CORRECCION_ESTRICTA, CorrectorCarrusel, EstadoCarrusel
from app.agentes.ciclo_correccion import HallazgoAbierto
from app.agentes.comun import AgenteError
from app.agentes.estratega import Brief
from app.agentes.red_seguridad import MODELO, arreglar_slide, frases_marcadas
from app.agentes.redactor import TextoSlide
from app.fuentes.cargador_fuente import Fragmento

FUENTE_ES = "El taller dura dos horas. Se entrega un certificado al final del curso."
FRAG = Fragmento(0, 0, len(FUENTE_ES), FUENTE_ES)
FUENTE = SimpleNamespace(texto=FUENTE_ES, fragmentos=[FRAG])
CAMPOS = [("titulo", 60), ("cuerpo", 120)]
FICHA = {"slides": [{"numero": 1, "campos": [
    {"nombre": "{{titulo}}", "tipo": "texto", "origen_valor": "llm", "longitud_max": 60, "obligatorio": True},
    {"nombre": "{{cuerpo}}", "tipo": "texto", "origen_valor": "llm", "longitud_max": 120, "obligatorio": True},
]}]}


def _texto(titulo="Aprendé en dos horas", cuerpo="El taller dura dos horas. Garantiza un empleo seguro."):
    return TextoSlide(1, {"titulo": titulo, "cuerpo": cuerpo}, (), "qwen", False)


def _hallazgo(evidencia="Sin verificar («cuerpo»): Garantiza un empleo seguro.", intentos=0):
    payload = {"hallazgo_id": "h1", "dimension": "fidelidad", "gravedad": "bloqueante", "evidencia": evidencia,
               "explicacion": "La fuente no lo dice.", "accion": "Quitar la promesa.", "responsable": "redactor"}
    return HallazgoAbierto("h1", 1, payload, seq_abierto=3, intentos=intentos)


# ---------------------------- escalón 3: la red de seguridad ----------------------------

def test_reconoce_la_frase_marcada_por_su_evidencia():
    assert frases_marcadas(_texto().campos, [_hallazgo().payload]) == {"cuerpo": {"Garantiza un empleo seguro."}}


def test_quita_la_frase_marcada_y_deja_el_resto_del_slide():
    arreglo = arreglar_slide(_texto(), CAMPOS, {"titulo", "cuerpo"}, [_hallazgo().payload], [FRAG], mismo_idioma=True)
    assert arreglo.texto.campos == {"titulo": "Aprendé en dos horas", "cuerpo": "El taller dura dos horas."}
    assert arreglo.acciones == {"cuerpo": "quitada"} and arreglo.texto.modelo == MODELO


def test_campo_obligatorio_vacio_con_fuente_en_el_mismo_idioma_lleva_una_oracion_literal():
    texto = _texto(cuerpo="Garantiza un empleo seguro.")
    arreglo = arreglar_slide(texto, CAMPOS, {"titulo", "cuerpo"}, [_hallazgo().payload], [FRAG], mismo_idioma=True)
    literal = arreglo.texto.campos["cuerpo"]
    assert arreglo.acciones == {"cuerpo": "literal"} and literal in FUENTE_ES
    hecho = arreglo.texto.hechos[-1]
    assert FUENTE_ES[hecho.inicio:hecho.fin] == literal  # la invariante de fidelidad: la cita está en la fuente


def test_con_fuente_en_otro_idioma_no_pega_texto_literal_sino_otra_frase_del_slide():
    texto = _texto(titulo="El taller dura dos horas", cuerpo="Garantiza un empleo seguro.")
    arreglo = arreglar_slide(texto, CAMPOS, {"titulo", "cuerpo"}, [_hallazgo().payload], [FRAG], mismo_idioma=False)
    assert arreglo.texto.campos["cuerpo"] == "El taller dura dos horas" and arreglo.acciones == {"cuerpo": "otra_frase"}


def test_una_cifra_marcada_por_el_codigo_se_reconoce_por_campo_y_numero():
    texto = _texto(cuerpo="El taller dura dos horas. Ahorra un 40% de tiempo.")
    h = _hallazgo(evidencia="«cuerpo»: la cifra 40% no está en los fragmentos asignados")
    assert frases_marcadas(texto.campos, [h.payload]) == {"cuerpo": {"Ahorra un 40% de tiempo."}}


def test_sin_frases_reconocibles_no_toca_nada():
    assert arreglar_slide(_texto(), CAMPOS, set(), [_hallazgo("otra cosa").payload], [FRAG], True) is None


# ---------------------------- la escalera en el corrector ----------------------------

def _corrector(redactar):
    resolucion = SimpleNamespace(ficha=FICHA)
    return CorrectorCarrusel(None, {"fuente": {"idioma_salida": "es"}}, resolucion, FUENTE, redactar=redactar)


def _estado():
    return EstadoCarrusel({1: _texto()}, Brief("ángulo", "tono", {1: (0,)}, "modelo", False))


def test_sube_un_escalon_por_intento_aunque_el_revisor_abra_hallazgos_nuevos():
    pedidos = []

    async def redactar(*args, correcciones=(), **kw):
        pedidos.append(correcciones)
        return _texto(cuerpo="El taller dura dos horas. Garantiza un empleo seguro.")

    corrector, estado = _corrector(redactar), _estado()
    for _ in range(3):  # cada ronda trae un hallazgo «nuevo» (intentos 0): la escalera va por slide
        estado = asyncio.run(corrector("redactor", 1, [_hallazgo()], estado))
    assert len(pedidos) == 2 and pedidos[0][0] != CORRECCION_ESTRICTA and pedidos[1][0] == CORRECCION_ESTRICTA
    assert estado.textos[1].modelo == MODELO and "Garantiza" not in estado.textos[1].campos["cuerpo"]


def test_si_el_redactor_falla_entra_la_red_de_seguridad_en_el_acto():
    async def redactar(*args, **kw):
        raise AgenteError("salida_invalida", "no valida")

    estado = asyncio.run(_corrector(redactar)("redactor", 1, [_hallazgo()], _estado()))
    assert estado.textos[1].campos["cuerpo"] == "El taller dura dos horas."


def test_cada_pedido_de_la_persona_arranca_la_escalera_de_nuevo():
    llamadas = []

    async def redactar(*args, correcciones=(), **kw):
        llamadas.append(correcciones)
        return _texto()

    corrector = _corrector(redactar)
    for _ in range(2):
        asyncio.run(corrector("redactor", 1, [_hallazgo()], _estado()))
    corrector.reiniciar_escalera()
    asyncio.run(corrector("redactor", 1, [_hallazgo()], _estado()))
    assert llamadas[2][0] != CORRECCION_ESTRICTA
