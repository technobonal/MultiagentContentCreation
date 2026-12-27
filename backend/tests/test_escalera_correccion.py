"""Escalera de corrección (2026-12-22): «Que lo corrija el agente» siempre termina con el slide arreglado.

Escalón 1 reescritura normal, 2 reescritura estricta, 3 red de seguridad por código (sin LLM). Sin red ni servidor.
"""

import asyncio
from dataclasses import replace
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


def test_con_fuente_en_otro_idioma_la_oracion_queda_para_traducir_y_nunca_se_repite_otro_campo():
    """run_d8f34f81: pegó «MOTOR CITY DUBAI…» en inglés y llenó el cuerpo copiando el título."""
    texto = _texto(titulo="El taller dura dos horas", cuerpo="Garantiza un empleo seguro.")
    arreglo = arreglar_slide(texto, CAMPOS, {"titulo", "cuerpo"}, [_hallazgo().payload], [FRAG], mismo_idioma=False)
    assert arreglo.acciones == {"cuerpo": "a_traducir"}
    assert arreglo.a_traducir == {"cuerpo": arreglo.texto.campos["cuerpo"]}
    assert arreglo.texto.campos["cuerpo"] != texto.campos["titulo"]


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
    arreglos = []
    for _ in range(3):  # cada ronda trae un hallazgo «nuevo» (intentos 0): la escalera va por slide
        estado = asyncio.run(corrector("redactor", 1, [_hallazgo()], estado))
        arreglos.append(estado.textos[1].arreglo)
    assert arreglos == ["agente", "agente_estricto", "quito_frase"]  # escalera, tanda 2: cómo se arregló
    assert len(pedidos) == 2 and pedidos[0][0] != CORRECCION_ESTRICTA and pedidos[1][0] == CORRECCION_ESTRICTA
    assert estado.textos[1].modelo == MODELO and "Garantiza" not in estado.textos[1].campos["cuerpo"]


def test_si_el_redactor_falla_entra_la_red_de_seguridad_en_el_acto():
    async def redactar(*args, **kw):
        raise AgenteError("salida_invalida", "no valida")

    estado = asyncio.run(_corrector(redactar)("redactor", 1, [_hallazgo()], _estado()))
    assert estado.textos[1].campos["cuerpo"] == "El taller dura dos horas."
    assert estado.textos[1].arreglo == "quito_frase"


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


def test_la_red_traduce_la_oracion_y_si_no_puede_no_pega_otro_idioma(monkeypatch):
    fuente_en = "The workshop lasts two hours. A certificate is given at the end of the course."
    frag = Fragmento(0, 0, len(fuente_en), fuente_en)
    fuente = SimpleNamespace(texto=fuente_en, fragmentos=[frag])
    corrector = CorrectorCarrusel(None, {"fuente": {"idioma_salida": "es"}}, SimpleNamespace(ficha=FICHA), fuente,
                                  redactar=None)
    corrector._escalones[1] = 2  # el próximo intento es el escalón 3
    estado = _estado()
    estado = EstadoCarrusel({1: _texto(cuerpo="Garantiza un empleo seguro.")}, estado.brief)

    async def traducir(oracion, maximo):
        return "Se entrega un certificado al final del curso."
    monkeypatch.setattr(corrector, "_traducir", traducir)
    nuevo = asyncio.run(corrector("redactor", 1, [_hallazgo()], estado))
    assert nuevo.textos[1].campos["cuerpo"] == "Se entrega un certificado al final del curso."
    assert nuevo.textos[1].arreglo == "frase_traducida"

    async def falla(oracion, maximo):
        return None
    monkeypatch.setattr(corrector, "_traducir", falla)
    corrector._escalones[1] = 2
    nuevo = asyncio.run(corrector("redactor", 1, [_hallazgo()], estado))
    assert "certificate" not in nuevo.textos[1].campos["cuerpo"].casefold()


def test_si_no_se_detecta_el_idioma_de_la_fuente_no_se_da_por_igual():
    fuente = SimpleNamespace(texto="RESIDENCES 268 GYM SAUNA", fragmentos=[])
    corrector = CorrectorCarrusel(None, {"fuente": {"idioma_salida": "es"}}, SimpleNamespace(ficha=FICHA), fuente)
    assert corrector._mismo_idioma() is False



def test_con_el_agente_una_frase_sin_cita_literal_se_vuelve_un_hallazgo_para_corregir():
    """run_0c1ace14: «Piscina para niños…» quedó «no_verificada» (cita no literal) y el agente no tenía qué corregir."""
    from app.agentes.adaptadores_ciclo import RevisorCarrusel

    afirmacion = SimpleNamespace(slide=1, afirmacion="Piscina para niños y tu espacio privado", veredicto="no_verificada",
                                 a_evento=lambda: {"slide": 1, "payload": {}})

    async def revisar_fidelidad(*a, **kw):
        return SimpleNamespace(hallazgos=[], afirmaciones=[afirmacion])

    revisor = RevisorCarrusel(None, None, {}, {}, FUENTE, revisar_codigo=lambda *a: [],
                              revisar_fidelidad=revisar_fidelidad, con_ids=lambda hs, primer_numero=1: list(hs))
    assert asyncio.run(revisor(_estado(), {1})).hallazgos == []  # durante el run, la invariante de siempre
    revisor.exigir_verificadas = True
    (h,) = asyncio.run(revisor(_estado(), {1})).hallazgos
    assert h.responsable == "redactor" and "Piscina para niños" in h.evidencia


def test_si_la_oracion_puesta_no_pasa_la_red_pone_otra_distinta():
    """Pedido de Frank: «que tenga el poder para colocar otra si esa no queda bien»."""
    texto = _texto(cuerpo="Garantiza un empleo seguro.")
    primera = arreglar_slide(texto, CAMPOS, {"cuerpo"}, [_hallazgo().payload], [FRAG], mismo_idioma=False)
    puesta = primera.a_traducir["cuerpo"]
    marcada = _hallazgo(evidencia=f"Sin cita literal: {puesta}").payload
    segunda = arreglar_slide(primera.texto, CAMPOS, {"cuerpo"}, [marcada], [FRAG], mismo_idioma=False, probadas={puesta})
    assert segunda.a_traducir["cuerpo"] not in (puesta, "")


def test_la_correccion_dice_como_se_arreglo_en_el_texto_propuesto():
    from app.runs.orquestador_real import _emitir_textos_propuestos

    class Ejecucion:
        def __init__(self):
            self.eventos = []

        async def emitir(self, **kw):
            self.eventos.append(kw)

    ejecucion = Ejecucion()
    corregido = replace(_texto(), arreglo="frase_fuente")
    asyncio.run(_emitir_textos_propuestos(ejecucion, corregido, causa=7))
    asyncio.run(_emitir_textos_propuestos(ejecucion, corregido))  # sin causa no es una corrección
    assert [e["payload"].get("arreglo") for e in ejecucion.eventos] == ["frase_fuente"] * 2 + [None] * 2


# ---------------------------- memoria de frases rechazadas (2026-12-24) ----------------------------

def test_la_segunda_ronda_le_recuerda_al_redactor_la_frase_ya_rechazada():
    pedidos = []

    async def redactar(*args, correcciones=(), **kw):
        pedidos.append(correcciones)
        return _texto()

    corrector = _corrector(redactar)
    asyncio.run(corrector("redactor", 1, [_hallazgo("Sin verificar («cuerpo»): Primera versión.")], _estado()))
    asyncio.run(corrector("redactor", 1, [_hallazgo("Sin verificar («cuerpo»): Segunda versión.")], _estado()))
    assert not any("ya se rechazaron" in c for c in pedidos[0])
    assert "ya se rechazaron" in pedidos[1][-1] and "Primera versión." in pedidos[1][-1]
    assert "Segunda versión." not in pedidos[1][-1]  # la de esta ronda ya va en la corrección normal


def test_la_memoria_sobrevive_a_un_nuevo_pedido_de_la_persona_y_no_repite_frases():
    pedidos = []

    async def redactar(*args, correcciones=(), **kw):
        pedidos.append(correcciones)
        return _texto()

    corrector = _corrector(redactar)
    asyncio.run(corrector("redactor", 1, [_hallazgo("La misma frase.")], _estado()))
    asyncio.run(corrector("redactor", 1, [_hallazgo("La misma frase.")], _estado()))
    corrector.reiniciar_escalera()
    asyncio.run(corrector("redactor", 1, [_hallazgo("Otra.")], _estado()))
    assert pedidos[2][-1].count("La misma frase.") == 1


def test_solo_recuerda_hallazgos_de_fidelidad_y_por_slide():
    corrector = _corrector(None)
    largo = replace(_hallazgo("«cuerpo» tiene 130 caracteres"), payload={**_hallazgo().payload, "dimension": "longitud",
                                                                         "evidencia": "«cuerpo» tiene 130 caracteres"})
    corrector._recordar_rechazadas(1, [largo, _hallazgo("Frase mala.")])
    assert corrector._rechazadas == {1: ["Frase mala."]}
    assert corrector._correcciones_slide(2, [_hallazgo()]) == corrector._correcciones([_hallazgo()])


# ---------------------------- run_6b3f2657: la red publicó los restos de un mapa ----------------------------

MAPA = ("MOTOR CITY DUBAI 20 TO DOWNTOWN AND\n\nDHABI DUBAI PALM JUMEIRAH 直 ARAB BURJ AL BEACH JUMEIRAH & BURJ DOWNTOWN "
        "KHALIFA TO SHARJAH & NORTH EMIRATES TECH HIGHWAY THE NEW TECH DISTRICT, JUST ACROSS THE E66\n\n"
        "picaoso cenamies TOTAL 268\n\nA LIFESTYLE WITH NO")
FRAG_MAPA = Fragmento(0, 0, len(MAPA), MAPA)


def _eco(titulo, cuerpo):
    return {**_hallazgo().payload, "dimension": "variedad", "evidencia": f"«{titulo}» / «{cuerpo}»",
            "explicacion": "El cuerpo repite el título en vez de desarrollarlo."}


def test_sin_una_oracion_que_se_entienda_el_slide_verificado_queda_como_estaba():
    texto = _texto("Doce modos para tu ritmo", "Un estilo de vida sin reglas: doce modos para tu ritmo.")
    hallazgo = _eco(*texto.campos.values())
    assert arreglar_slide(texto, CAMPOS, {"titulo", "cuerpo"}, [hallazgo], [FRAG_MAPA], mismo_idioma=False) is None


def test_si_el_cuerpo_repite_el_titulo_la_red_solo_cambia_el_cuerpo():
    texto = _texto("Doce modos para tu ritmo", "Un estilo de vida sin reglas: doce modos para tu ritmo.")
    arreglo = arreglar_slide(texto, CAMPOS, {"titulo", "cuerpo"}, [_eco(*texto.campos.values())], [FRAG_MAPA, FRAG], True)
    assert arreglo.texto.campos["titulo"] == texto.campos["titulo"]
    assert arreglo.texto.campos["cuerpo"] in FUENTE_ES


def test_una_traduccion_rota_no_entra_y_el_estado_es_el_mismo(monkeypatch):
    corrector = _corrector(None)
    corrector._escalones[1] = 2
    monkeypatch.setattr(corrector, "_mismo_idioma", lambda: False)

    async def rota(oracion, maximo):
        return "Motor city dubai 20 a downtown y"
    monkeypatch.setattr(corrector, "_traducir", rota)
    estado = _estado()
    estado = EstadoCarrusel({1: _texto(cuerpo="Garantiza un empleo seguro.")}, estado.brief)
    assert asyncio.run(corrector("redactor", 1, [_hallazgo()], estado)) is estado


def test_el_segundo_intento_de_un_texto_repetido_no_usa_el_modo_estricto():
    from app.agentes.adaptadores_ciclo import CORRECCION_REPETIDA

    corrector = _corrector(None)
    eco = replace(_hallazgo(), payload=_eco("A", "B"))
    assert corrector._pedido_escalon(2, 1, [eco])[0] == CORRECCION_REPETIDA
    assert corrector._pedido_escalon(2, 1, [eco, _hallazgo()])[0] == CORRECCION_ESTRICTA
