"""Revisor de fidelidad: comprueba cada afirmación factual del texto de un slide contra la fuente.

Basado en el verificador del spike v3b, con estas decisiones:
- Se verifica POR SLIDE y solo con los fragmentos que el estratega le asignó (`Brief.fragmentos_por_slide`),
  no con la fuente entera: cabe en el límite de tokens por minuto y la evidencia queda acotada.
- La cita debe ser un único trozo literal (tolerando espacios) dentro de esos fragmentos. Se ubica
  con `ubicar_hecho` (verificar_hechos.py), de modo que se cumple `fuente.texto[inicio:fin] ==
  cita.fragmento`. Si no es literal, un veredicto que respalda pasa a `no_verificada`, que nunca
  abre un hallazgo.
- El código impone las reglas del contrato `verificacion_fidelidad` (una opinión o CTA nunca
  lleva veredicto distinto de `no_aplica`; una cifra o un `contradice` la vuelven factual).
- Además, el código comprueba por su cuenta que las cifras del slide existan en los fragmentos,
  sin depender del LLM. El hallazgo de cifra lleva la frase donde aparece la cifra (para que el
  corrector la ubique), compara cifras exactas (no subcadenas) e ignora los marcadores de lista
  («1.», «2)») al inicio de línea.
- Gravedad: `contradice` y `no_respaldada` son bloqueantes; `parcialmente_respaldada` es mayor.
  Una cifra que el código no encuentra en los fragmentos es mayor (respaldo del LLM, con más
  riesgo de falso positivo por cifras derivadas, como «3 pasos»).
- Lo que se juzga lo define el código: `frases.py` separa el texto de cada slide en frases numeradas y el modelo
  solo devuelve el número y su veredicto. Así no puede reformular, suavizar ni agregar afirmaciones.
- Ninguna frase pasa sin veredicto: si falta alguna se pide el slide una vez más, solo; la que siga faltando abre
  un hallazgo que nadie corrige solo, así que el run lo tiene que mirar una persona.
- Fallback solo dentro de la cadena propia del revisor (`config.GROQ_FALLBACK_REVISOR`, tanda 10B): ambos
  modelos son gpt-oss, de otra familia que el redactor (qwen), así que la independencia se mantiene y,
  cuando un modelo no tiene cupo de tokens, el otro responde en vez de esperar. Si ninguno tiene cupo y la espera
  es larga, contestan los mismos gpt-oss en Cloudflare (respaldo_cloudflare.py). El revisor nunca cae al
  modelo del redactor. El cliente decide el modelo según el rol «revisor_a».

Entrada:  el `Brief`, la fuente cargada y los `TextoSlide` del redactor.
Salida:   un `ResultadoFidelidad` con las afirmaciones verificadas, los hallazgos y el sello.

`TextoSlide` trae .numero (int) y .campos (nombre sin llaves -> texto); también se acepta .slide.
"""

from __future__ import annotations

import logging
import re
from collections.abc import Awaitable, Callable, Container, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING, Any

from app import config
from app.agentes.cliente_llm import ClienteLLM
from app.agentes.comun import AgenteError, cargar_prompt, pedir_json
from app.agentes.estratega import Brief
from app.agentes.frases import ABREVIATURAS, Frase, frases_del_slide
from app.agentes.revisor_codigo import (
    Hallazgo, crear_hallazgo, detectar_idioma, leer_campo, nombre_campo, oracion_usable, ordenar_hallazgos,
    recortar_texto)
from app.agentes.verificar_hechos import HechoUbicado, quitar_bordes, ubicar_hecho
from app.fuentes.cargador_fuente import Fragmento, FuenteCargada

# TextoSlide solo se usa en anotaciones: así este módulo no depende de que redactor.py importe.
if TYPE_CHECKING:
    from app.agentes.redactor import TextoSlide

# Rol del cliente LLM para el revisor: debe existir en ClienteGroq.modelos (revisor_a = gpt-oss-120b).
# Su cadena de fallback propia sale de config.GROQ_FALLBACK_REVISOR (ver el docstring del módulo).
ROL_REVISOR = "revisor_a"

# Tokens de salida que se piden (y se reservan en el límite por minuto). Antes eran 4000 (valor del spike): esa
# reserva casi llenaba la ventana y cada llamada esperaba ~1 minuto. Ahora sale de config (2000 por defecto,
# medido en la 10A); si el modelo se queda corto aparece finish_reason=length y se sube LLM_MAX_TOKENS_REVISOR.
MAX_TOKENS_REVISOR = config.LLM_MAX_TOKENS_REVISOR

# Slides por llamada del revisor real (ver config). Con un `pedir` inyectado se usa 1, salvo que se pida otro valor.
SLIDES_POR_LLAMADA = config.LLM_REVISOR_SLIDES_POR_LLAMADA

# Separador entre slides en el mensaje de una llamada agrupada.
SEPARADOR_SLIDES = "\n\n---\n\n"

# Parámetros extra de la API para el revisor: razonamiento bajo deja espacio al JSON (valor del spike).
EXTRA_REVISOR = {"reasoning_effort": "low"}

# Longitud máxima de la cita.
CITA_MAX_CHARS = 300

# Largo máximo (en caracteres) de la frase de contexto que acompaña a una cifra sin respaldo. Es corto a
# propósito: `crear_hallazgo` puede tener un tope de longitud para la evidencia.
FRASE_CIFRA_MAX_CHARS = 100

# Identificadores de afirmación a1 a a999 (contrato `verificacion_fidelidad`).
MAX_AFIRMACIONES_RUN = 999
_ID_AFIRMACION = re.compile(r"a[0-9]{1,3}")

TIPOS = ("factual", "opinion_cta")
VEREDICTOS_FACTUALES = ("respaldada", "parcialmente_respaldada", "no_respaldada", "contradice")
VEREDICTOS_QUE_RESPALDAN = ("respaldada", "parcialmente_respaldada")
VEREDICTOS = (*VEREDICTOS_FACTUALES, "no_verificada", "no_aplica")

# Un número con separadores opcionales y, si lo hay, su símbolo de porcentaje.
_CIFRA = re.compile(r"(\d+(?:[.,]\d+)*)(\s?%)?")

# Marcador de lista: 1 o 2 dígitos al inicio de línea (tras una viñeta opcional), seguidos de «.» o «)» y un
# espacio. «1.5 millones» no cuenta (tras el punto no hay espacio) y una cifra a mitad de línea tampoco.
_MARCADOR_LISTA = re.compile(r"[ \t]*(?:[-*•][ \t]+)?(?P<n>\d{1,2})[.)]\s")

# Quita los comentarios HTML del prompt (no deben viajar al modelo).
_COMENTARIO_HTML = re.compile(r"<!--.*?-->", re.DOTALL)

# Función que envía (sistema, usuario) al revisor y devuelve el JSON ya interpretado.
Pedir = Callable[[str, str], Awaitable[Mapping[str, Any]]]


@dataclass(frozen=True)
class Afirmacion:
    """Una afirmación verificada, conforme al payload de `verificacion_fidelidad`."""

    afirmacion_id: str
    slide: int
    afirmacion: str
    clasificacion: str  # "factual" u "opinion_cta"
    veredicto: str
    cita: dict | None  # {"fragmento", "inicio", "fin"} o None
    motivo: str

    def __post_init__(self):
        """Impone las 4 reglas de coherencia del contrato para no emitir nunca un evento inválido."""
        v, c = self.veredicto, self.clasificacion
        # Valores básicos: id, enumeraciones y textos no vacíos.
        if not _ID_AFIRMACION.fullmatch(self.afirmacion_id):
            raise AgenteError("afirmacion_invalida", f"Id de afirmación inválido: {self.afirmacion_id!r}.")
        if c not in TIPOS or v not in VEREDICTOS:
            raise AgenteError("afirmacion_invalida", f"Clasificación o veredicto desconocido: {c!r}/{v!r}.")
        if not self.afirmacion.strip() or not self.motivo.strip():
            raise AgenteError("afirmacion_invalida", "La afirmación y el motivo no pueden estar vacíos.")
        # Regla 1: un veredicto que respalda exige una cita literal.
        if v in VEREDICTOS_QUE_RESPALDAN and self.cita is None:
            raise AgenteError("afirmacion_invalida", f"El veredicto {v!r} exige una cita.")
        # Regla 2: una opinión o CTA solo puede tener el veredicto no_aplica.
        if c == "opinion_cta" and v != "no_aplica":
            raise AgenteError("afirmacion_invalida", "Una opinión o CTA solo admite el veredicto no_aplica.")
        # Regla 3: no_aplica solo es legítimo para opinión o CTA.
        if v == "no_aplica" and c != "opinion_cta":
            raise AgenteError("afirmacion_invalida", "El veredicto no_aplica exige clasificación opinion_cta.")
        # Regla 4: «contradice» habla de un hecho, así que la afirmación es siempre factual.
        if v == "contradice" and c != "factual":
            raise AgenteError("afirmacion_invalida", "El veredicto contradice exige clasificación factual.")
        # Comprobación extra: la cita, si existe, tiene fragmento y posiciones coherentes.
        if self.cita is not None:
            fragmento, inicio, fin = (self.cita.get(k) for k in ("fragmento", "inicio", "fin"))
            if (not isinstance(fragmento, str) or not fragmento or len(fragmento) > CITA_MAX_CHARS
                    or not isinstance(inicio, int) or not isinstance(fin, int) or not 0 <= inicio < fin):
                raise AgenteError("afirmacion_invalida", "La cita no tiene fragmento y posiciones válidas.")

    def a_evento(self) -> dict:
        """{"slide", "payload"} listo para el evento `verificacion_fidelidad` (el slide va en el sobre)."""
        return {
            "slide": self.slide,
            "payload": {
                "afirmacion_id": self.afirmacion_id,
                "afirmacion": self.afirmacion,
                "clasificacion": self.clasificacion,
                "veredicto": self.veredicto,
                "cita": self.cita,
                "motivo": self.motivo,
            },
        }


@dataclass(frozen=True)
class ResultadoFidelidad:
    """Resultado de revisar todos los slides: afirmaciones, hallazgos y resumen (sello)."""

    afirmaciones: list[Afirmacion]
    hallazgos: list[Hallazgo]
    sello: dict


# ---------------------------------------------------------------- cifras

def _normalizar_cifra(numero: str) -> str:
    """Unifica la coma decimal con el punto para comparar «1,5» con «1.5»."""
    return numero.replace(",", ".")


def _sin_separadores(numero: str) -> str:
    """Deja solo los dígitos, para que «1.000» y «1000» se reconozcan como la misma cifra."""
    return re.sub(r"[.,]", "", numero)


def _cifras(texto: str) -> list[str]:
    """Cifras del texto tal como están escritas, sin repetidas y en orden de aparición."""
    vistas = []
    # Cada coincidencia aporta su número (el símbolo % no cuenta para comparar).
    for m in _CIFRA.finditer(texto):
        if m.group(1) not in vistas:
            vistas.append(m.group(1))
    return vistas


def _cifras_de_fragmentos(fragmentos: Sequence[str]) -> set[str]:
    """Conjunto de cifras de los fragmentos, en forma normalizada y sin separadores."""
    conjunto = set()
    # Se guardan las dos formas para tolerar «1.000» frente a «1000».
    for fragmento in fragmentos:
        for cifra in _cifras(fragmento):
            conjunto.add(_normalizar_cifra(cifra))
            conjunto.add(_sin_separadores(cifra))
    return conjunto


def _cifras_exactas(texto: str) -> set[str]:
    """Cifras de un texto como conjunto de formas exactas (normalizada y sin separadores), sin subcadenas.

    Sirve para decidir si una cifra ya está señalada: «1» coincide con «1», pero no con «11» ni con «2024».
    """
    conjunto = set()
    for cifra in _cifras(texto):
        conjunto.add(_normalizar_cifra(cifra))
        conjunto.add(_sin_separadores(cifra))
    return conjunto


def _es_marcador_de_lista(texto: str, inicio: int) -> bool:
    """True si el número que empieza en `inicio` es un marcador de lista («1.», «2)») al inicio de línea."""
    inicio_linea = texto.rfind("\n", 0, inicio) + 1
    m = _MARCADOR_LISTA.match(texto, inicio_linea)
    return m is not None and m.start("n") == inicio


def _frase_de_cifra(texto: str, inicio: int, fin: int) -> str:
    """Trozo corto de `texto` alrededor de la cifra (posiciones inicio:fin), para que el corrector la ubique."""
    mitad = max(0, (FRASE_CIFRA_MAX_CHARS - (fin - inicio)) // 2)
    desde = max(0, inicio - mitad)
    hasta = min(len(texto), fin + mitad)
    # Si el corte cae a mitad de palabra, se acerca al siguiente espacio sin pasar de la cifra.
    if desde > 0 and not texto[desde - 1].isspace():
        espacio = texto.find(" ", desde, inicio)
        if espacio != -1:
            desde = espacio + 1
    frase = " ".join(texto[desde:hasta].split())
    return ("…" if desde > 0 else "") + frase + ("…" if hasta < len(texto) else "")


# Código de letras y número («E66», «A-7», «ISO9001»): se compara entero, no como cifra suelta. En el slide va pegado
# (o con guion); en la fuente se tolera un espacio («E 66»). Visto en run_843635e2: el slide decía «E11» donde la fuente
# dice «E611», y el aviso hablaba de «la cifra 11».
_CODIGO_SLIDE = re.compile(r"\b([A-Z]{1,3})-?(\d+)\b")
_CODIGO_FUENTE = re.compile(r"\b([A-Z]{1,3})[\s-]?(\d+)\b")


def _codigos_de_fragmentos(fragmentos: Sequence[str]) -> set[str]:
    return {m.group(1) + m.group(2) for f in fragmentos for m in _CODIGO_FUENTE.finditer(f)}


def hallazgos_por_cifras(slide: int, campos: Mapping[str, str], fragmentos: Sequence[str],
                         hallazgos_llm: Sequence[Hallazgo]) -> list[Hallazgo]:
    """Marca las cifras del slide que no aparecen en los fragmentos asignados (control por código).

    Ignora los marcadores de lista y compara cifras exactas con lo que el LLM ya señaló. La evidencia
    incluye la frase donde aparece la cifra, para que el corrector sepa dónde actuar.
    """
    disponibles = _cifras_de_fragmentos(fragmentos)
    codigos_fuente = _codigos_de_fragmentos(fragmentos)
    # Cifras exactas que el LLM ya señaló en este slide (sin tratar «1» como parte de «11»).
    senaladas = set()
    senalados_codigos = set()
    for h in hallazgos_llm:
        if h.slide == slide:
            senaladas |= _cifras_exactas(h.evidencia)
            senalados_codigos |= {m.group(1) + m.group(2) for m in _CODIGO_SLIDE.finditer(h.evidencia)}
    hallazgos = []
    vistas = set()
    # Se recorren todos los campos del slide buscando cifras.
    for nombre, texto in campos.items():
        if not isinstance(texto, str):
            continue
        # Primero los códigos: su número no se vuelve a mirar como cifra suelta.
        en_codigo: set[int] = set()
        for m in _CODIGO_SLIDE.finditer(texto):
            en_codigo.add(m.start(2))
            codigo = m.group(1) + m.group(2)
            if codigo in codigos_fuente or codigo in vistas or codigo in senalados_codigos:
                continue
            vistas.add(codigo)
            frase = _frase_de_cifra(texto, m.start(), m.end())
            hallazgos.append(crear_hallazgo(
                "fidelidad", "mayor", slide,
                f"«{nombre_campo(nombre)}»: el código {m.group(0)} no está en los fragmentos asignados "
                f"(frase: «{frase}»)",
                "El código no aparece tal cual en la fuente que respalda este slide.",
                f"Los fragmentos asignados no contienen el código {m.group(0)}. Cópialo tal como está en la fuente "
                "o quítalo de esa frase.",
                "redactor"))
        for m in _CIFRA.finditer(texto):
            cifra = m.group(1)
            clave = _normalizar_cifra(cifra)
            # Un marcador de lista no es una cifra factual: no se verifica; el número de un código ya se miró arriba.
            if _es_marcador_de_lista(texto, m.start(1)) or m.start(1) in en_codigo:
                continue
            esta = clave in disponibles or _sin_separadores(cifra) in disponibles
            ya_senalada = clave in senaladas or _sin_separadores(cifra) in senaladas
            # Una cifra respaldada, repetida o ya señalada por el LLM no abre hallazgo nuevo.
            if esta or clave in vistas or ya_senalada:
                continue
            vistas.add(clave)
            frase = _frase_de_cifra(texto, m.start(1), m.end(1))
            hallazgos.append(crear_hallazgo(
                "fidelidad", "mayor", slide,
                f"«{nombre_campo(nombre)}»: la cifra {cifra} no está en los fragmentos asignados "
                f"(frase: «{frase}»)",
                "La cifra no aparece en la fuente que respalda este slide.",
                f"Los fragmentos asignados no contienen la cifra {cifra}. Quítala de esa frase "
                "(o describe el elemento sin cantidad); no la reformules con otro número.",
                "redactor"))
    return hallazgos


log = logging.getLogger(__name__)

# ---------------------------------------------------------------- citas y afirmaciones

def _por_que_no_es_literal(cita: object) -> str:
    """Causa legible de una cita rechazada, solo para el log (el contrato no la guarda)."""
    if not isinstance(cita, str) or not cita.strip():
        return "sin cita"
    if len(cita.strip()) > CITA_MAX_CHARS:
        return f"demasiado larga ({len(cita.strip())} caracteres, tope {CITA_MAX_CHARS})"
    limpia = quitar_bordes(cita)
    if "..." in limpia or "…" in limpia:
        return "une trozos con puntos suspensivos"
    return "no aparece en los fragmentos asignados"


# Un trozo más corto que esto («y», «de») aparece en cualquier lado: no sirve de ancla.
_TROZO_MIN_CHARS = 4


def _tramo_de_trozos(cita: str, fragmentos: Sequence[Fragmento]) -> dict | None:
    """Cita con «...»: el tramo continuo de un fragmento que contiene todos los trozos EN ORDEN, o None.

    Cumple fuente.texto[inicio:fin] == fragmento como cualquier cita. Si el tramo pasa el tope de largo, no vale:
    ahí el modelo sí estaba uniendo ideas lejanas.
    """
    trozos = [t.strip(" ,;:") for t in re.split(r"\.\.\.|…", cita)]
    trozos = [t for t in trozos if t]
    if len(trozos) < 2 or any(len(t) < _TROZO_MIN_CHARS for t in trozos):
        return None
    for frag in fragmentos:
        ubicados = [ubicar_hecho(t, [frag]) for t in trozos]
        if any(u is None for u in ubicados):
            continue
        if any(b.inicio < a.fin for a, b in zip(ubicados, ubicados[1:])):  # fuera de orden: no es la misma frase
            continue
        inicio, fin = ubicados[0].inicio, ubicados[-1].fin
        tramo = frag.texto[inicio - frag.inicio:fin - frag.inicio]
        if len(tramo) <= CITA_MAX_CHARS:
            return {"fragmento": tramo, "inicio": inicio, "fin": fin}
    return None


# UX4 · Cita compuesta: el modelo une puntos de una lista («I. …; III. …»), oraciones separadas o copia un párrafo entero.
COMPUESTA_MAX_CHARS = 1500
_CORTE_ELIPSIS = re.compile(r"\.\.\.|…")
# Dentro de cada parte: punto y coma, salto de línea o fin de oración (el «I.» o el «VIII.» de una lista no lo son).
_CORTE_PARTES = re.compile(r";\s*|\n+|(?<=[^\W\d_]{4}[.!?])(?<![IVXLC]{4}\.)\s+")
_NEXO = re.compile(r"^(?:y|e|and)\s+", re.IGNORECASE)
_PRINCIPAL_MIN_CHARS = 15  # el trozo que se muestra tiene que decir algo por sí solo
# Una negación en la misma frase, antes del trozo («no se cobra…» citado como «cobra…»). «No sólo… sino» suma: no niega.
_NEGACION_ANTES = re.compile(
    r"\b(?:no|ni|nunca|jam[aá]s|sin|tampoco|not|never|without|nor|n[aã]o|nem|sem)\b"
    r"(?!\s+(?:s[oó]lo|solamente|[uú]nicamente|only|just|merely|s[oó]|apenas|somente)\b)[^.;:!?\n]*$", re.IGNORECASE)


def _cita_compuesta(cita: str, fragmentos: Sequence[Fragmento]) -> tuple[dict, list[str]] | None:
    """Cita hecha de varios trozos: vale solo si TODOS son literales de los fragmentos del slide.

    Devuelve (el trozo más largo como cita del contrato, los demás como están en la fuente), o None. Un solo trozo que
    no esté, o que en la fuente venga después de una negación que el modelo omitió, invalida la cita entera.
    """
    if len(cita) > COMPUESTA_MAX_CHARS:
        return None
    ubicados: list[HechoUbicado] = []
    por_elipsis = _CORTE_ELIPSIS.split(cita)
    for parte in por_elipsis:
        trozos = [t for t in (quitar_bordes(t).strip(" ,;:") for t in _CORTE_PARTES.split(parte)) if t]
        for trozo in trozos:
            # Junto a «...» el modelo recortó a mitad de frase: unas palabras sueltas no prueban nada.
            if len(trozo) < _TROZO_MIN_CHARS or (len(por_elipsis) > 1 and len(trozo.split()) < 3):
                return None
            # La «y» con la que el modelo une dos trozos no es de la fuente: se prueba también sin ella.
            u = ubicar_hecho(trozo, fragmentos) or (ubicar_hecho(_NEXO.sub("", trozo), fragmentos) if ubicados else None)
            if u is None and trozo[0].islower():  # «la salud…» donde la fuente empieza la oración: «La salud…»
                u = ubicar_hecho(trozo[0].upper() + trozo[1:], fragmentos)
            if u is None:
                return None
            frag = next(f for f in fragmentos if f.indice == u.fragmento)
            if _NEGACION_ANTES.search(frag.texto[:u.inicio - frag.inicio]):
                return None
            ubicados.append(u)
    posibles = [u for u in ubicados if _PRINCIPAL_MIN_CHARS <= len(u.texto) <= CITA_MAX_CHARS]
    if len(ubicados) < 2 or not posibles:
        return None
    principal = max(posibles, key=lambda u: len(u.texto))
    otros = list(dict.fromkeys(" ".join(u.texto.split()) for u in ubicados if u is not principal))
    return {"fragmento": principal.texto, "inicio": principal.inicio, "fin": principal.fin}, otros


def _localizar_cita_y_resto(cita: object, fragmentos: Sequence[Fragmento]) -> tuple[dict | None, list[str]]:
    """La cita literal y, si el modelo unió varios trozos (todos comprobados), los demás para mostrarlos en el motivo."""
    simple = _localizar_cita(cita, fragmentos)
    if simple is not None or not isinstance(cita, str):
        return simple, []
    return _cita_compuesta(quitar_bordes(cita), fragmentos) or (None, [])


def _localizar_cita(cita: object, fragmentos: Sequence[Fragmento]) -> dict | None:
    """Ubica una cita literal en los fragmentos asignados con `ubicar_hecho`.

    Devuelve {fragmento, inicio, fin} con posiciones absolutas en la fuente, o None si no es literal.
    """
    # Solo se aceptan cadenas con contenido y dentro del tope.
    if not isinstance(cita, str) or not cita.strip() or len(cita.strip()) > CITA_MAX_CHARS:
        return None
    # Las comillas y los «...» de los extremos no son parte de la cita (el modelo los suele agregar al recortar).
    cita = quitar_bordes(cita)
    if not cita:
        return None
    # Unir trozos con «...» no es citar; pero si todos están en orden en un mismo fragmento, la cita pasa a ser el
    # tramo CONTINUO de la fuente que los abarca (con lo que el modelo omitió): sigue siendo literal.
    if "..." in cita or "…" in cita:
        return _tramo_de_trozos(cita, fragmentos)
    ubicado = ubicar_hecho(cita, fragmentos)
    # El fragmento guardado es el trozo exacto de la fuente (cumple fuente.texto[inicio:fin]).
    if ubicado is None or len(ubicado.texto) > CITA_MAX_CHARS:
        return None
    return {"fragmento": ubicado.texto, "inicio": ubicado.inicio, "fin": ubicado.fin}


# Comienzo del motivo de una cita descartada: lo escribe el código y dice la CAUSA (las métricas la cuentan, M2.3b).
# «Fuera de los asignados» = la frase está en la fuente pero no en lo que se le dio a este slide: falla de
# RECUPERACIÓN (qué fragmentos se asignan), no del modelo. «No literal» = no está en ninguna parte: falla del LLM.
MOTIVO_CITA_FUERA = "La cita está en la fuente, pero fuera de los fragmentos asignados a este slide."
MOTIVO_CITA_NO_LITERAL = "La cita no es literal de la fuente."


# Un trayecto dice de dónde sale («15 minutos desde el aeropuerto»): si la cita solo da el destino («15 MIN TO GLOBAL
# VILLAGE»), el origen lo inventó el redactor y el modelo lo deja pasar (run_1f797106). Salir del propio lugar del que
# habla la fuente («desde tu casa») no agrega nada.
_TRAYECTO = re.compile(r"\b(?:min|minutos?|horas?|km|kil[oó]metros?|quil[oô]metros?|metros|tiempo|tempo|distancia|distância"
                       r"|llegar|chegar)\b", re.IGNORECASE)
_ORIGEN = re.compile(r"\b(?:desde|a partir d(?:e|el|o|a))\s+(?!\d)"
                     r"(?!(?:(?:el|la|los|las|tu|tus|su|sus|o|a|seu|sua|este|esta)\s+)?"
                     r"(?:casa|hogar|lar|vivienda|residencia|residência|apartamento|edificio|edifício|proyecto|projeto"
                     r"|complejo|complexo|aqu[ií]|puerta|porta)\b)[^.,;:]+", re.IGNORECASE)
_ORIGEN_EN_CITA = re.compile(r"\b(?:from|desde|a partir d(?:e|el|o|a)|away|del?|d[oa])\b", re.IGNORECASE)


def origen_inventado(frase: str, cita: str) -> str | None:
    """El «desde…» de un trayecto que la cita no dice, o None si no hay nada que objetar."""
    origen = _ORIGEN.search(frase)
    if origen is None or not _TRAYECTO.search(frase) or _ORIGEN_EN_CITA.search(cita):
        return None
    return origen.group(0).strip()


def _normalizar_afirmacion(crudo: Mapping, slide: int, numero: int,
                           fragmentos: Sequence[Fragmento], frase: str,
                           todos: Sequence[Fragmento] = ()) -> Afirmacion:
    """Une el juicio del modelo con la frase del slide (la pone el código) e impone las reglas del contrato."""
    texto = recortar_texto(frase)
    motivo = recortar_texto(crudo.get("motivo") or "Sin motivo indicado.")
    tipo = crudo.get("tipo")
    veredicto = crudo.get("veredicto")
    # Ante la duda es factual; una cifra o un «contradice» la vuelven factual siempre.
    if tipo not in TIPOS or _cifras(texto) or veredicto == "contradice":
        tipo = "factual"
    ident = f"a{numero}"
    # Una opinión o CTA nunca lleva veredicto distinto de no_aplica ni cita.
    if tipo == "opinion_cta":
        return Afirmacion(ident, slide, texto, "opinion_cta", "no_aplica", None, motivo)
    cita, resto = _localizar_cita_y_resto(crudo.get("cita"), fragmentos)
    if resto and veredicto in VEREDICTOS_FACTUALES:
        motivo = recortar_texto(f"{motivo} La fuente también dice: " + "; ".join(f"«{t}»" for t in resto))
    # Respaldo sin cita literal o veredicto inválido: no se puede verificar, nunca abre hallazgo.
    if veredicto in VEREDICTOS_QUE_RESPALDAN and cita is None:
        veredicto = "no_verificada"
        crudo_cita = crudo.get("cita")
        log.warning(
            "Cita rechazada (slide %d, %s): %s. Cita del modelo: %r",
            slide, ident, _por_que_no_es_literal(crudo_cita),
            crudo_cita[:400] if isinstance(crudo_cita, str) else crudo_cita,
        )
        # La evidencia sigue acotada a los fragmentos del slide (sigue en no_verificada); solo cambia la causa.
        fuera = bool(todos) and _localizar_cita_y_resto(crudo_cita, todos)[0] is not None
        motivo = recortar_texto(f"{MOTIVO_CITA_FUERA if fuera else MOTIVO_CITA_NO_LITERAL} {motivo}")
    elif veredicto not in VEREDICTOS_FACTUALES:
        veredicto, cita = "no_verificada", None
        motivo = recortar_texto(f"El modelo no dio un veredicto válido. {motivo}")
    elif veredicto == "respaldada" and cita and (origen := origen_inventado(texto, str(crudo.get("cita")))):
        veredicto = "parcialmente_respaldada"
        motivo = recortar_texto(f"La fuente no dice «{origen}»: da el destino, pero no desde dónde se mide.")
    return Afirmacion(ident, slide, texto, "factual", veredicto, cita, motivo)


def hallazgo_de_afirmacion(af: Afirmacion) -> Hallazgo | None:
    """Hallazgo de una afirmación: bloqueante si contradice o no está respaldada, mayor si es parcial."""
    # Solo estos tres veredictos abren hallazgo; respaldada, no_verificada y no_aplica no.
    if af.veredicto in ("contradice", "no_respaldada"):
        gravedad = "bloqueante"
    elif af.veredicto == "parcialmente_respaldada":
        gravedad = "mayor"
    else:
        return None
    return crear_hallazgo(
        "fidelidad", gravedad, af.slide, af.afirmacion, af.motivo,
        "Reescribe la afirmación para que coincida con la fuente o elimínala.", "redactor")


# ---------------------------------------------------------------- llamada al modelo

def _prompt_sistema() -> str:
    """Prompt de sistema del revisor (revisor.md, junto a los demás prompts), sin los comentarios HTML."""
    return _COMENTARIO_HTML.sub("", cargar_prompt("revisor")).strip()


def _validar_respuesta(dato: Any) -> list[str]:
    """Validador para `pedir_json`: acepta {"slides": [{"slide", "afirmaciones"}]} o, de un solo slide,
    {"afirmaciones": [...]}. Devuelve la lista de errores (vacía si la forma sirve)."""
    # Tolerante a propósito: un elemento ilegible de «slides» no tumba el run, ese slide se revisa solo después.
    if isinstance(dato, Mapping) and (
        isinstance(dato.get("afirmaciones"), list) or isinstance(dato.get("slides"), list)
    ):
        return []
    return ['Devuelve un objeto JSON {"slides": [{"slide": N, "afirmaciones": [...]}]}, un elemento por slide.']


_NUMERO = re.compile(r"\d+")


def _numero_slide(valor: Any) -> int | None:
    """Número de slide de un elemento de la respuesta: acepta 4, "4" o "SLIDE 4" (None si no hay número)."""
    if isinstance(valor, bool):
        return None
    if isinstance(valor, int):
        return valor
    if isinstance(valor, str):
        m = _NUMERO.search(valor)
        return int(m.group()) if m else None
    return None


def _crudas_por_slide(respuesta: Any, slides: Sequence[int]) -> dict[int, list]:
    """Juicios crudos de cada slide pedido. Un slide que la respuesta no trae queda fuera del mapa."""
    if not isinstance(respuesta, Mapping):
        return {}
    por_slide: dict[int, list] = {}
    lista = respuesta.get("slides")
    if isinstance(lista, list):
        for s in lista:
            numero = _numero_slide(s.get("slide")) if isinstance(s, Mapping) else None
            # Solo cuentan los slides pedidos; el primero que aparece manda si el modelo repite uno.
            if numero in slides and isinstance(s.get("afirmaciones"), list):
                por_slide.setdefault(numero, s["afirmaciones"])
    # Forma de un solo slide (la de siempre): solo vale si se pidió un único slide.
    elif len(slides) == 1 and isinstance(respuesta.get("afirmaciones"), list):
        por_slide[slides[0]] = respuesta["afirmaciones"]
    return por_slide


# Veredictos que se conservan si la frase no cambió (CR4-1). «no_verificada» queda fuera a propósito: es una falla de
# la cita, no un juicio, y volver a pedirla la puede recuperar.
VEREDICTOS_REUTILIZABLES = (*VEREDICTOS_FACTUALES, "no_aplica")

# Una oración literal más corta que esto puede ser un trozo casual de la fuente: la juzga el modelo.
LITERAL_MIN_PALABRAS = 4
MOTIVO_LITERAL = "Es una oración copiada literalmente de la fuente (comprobado por código)."
_CIERRES = "\"'»”)]"


def _es_oracion_completa(texto: str, inicio: int, fin: int) -> bool:
    """True si `texto[inicio:fin]` es una oración entera: un trozo puede perder un «no» o una condición.

    Un salto de línea simple no cuenta como límite (en un PDF corta oraciones por la mitad)."""
    antes = texto[:inicio].rstrip(" \t\r\n\"'«“([¿¡")
    corte_antes = texto[len(antes):inicio]
    if antes and corte_antes.count("\n") < 2:
        palabra = re.search(r"([^\W\d_]+)\.$", antes)
        # Sin espacio es un número («1.5»); tras «aprox.» o «Dr.» la oración empezó antes.
        if (antes[-1] not in ".!?…" or not any(c.isspace() for c in corte_antes)
                or (palabra and palabra.group(1).lower() in ABREVIATURAS)):
            return False
    if texto[inicio:fin].rstrip(_CIERRES).endswith((".", "!", "…")):
        return True
    despues = texto[fin:].lstrip(_CIERRES)
    return not despues.strip() or despues[0] in ".!…" or re.match(r"[ \t\r]*\n[ \t\r]*\n", despues) is not None


def _literal_de_la_fuente(slide: int, frase: Frase, fragmentos: Sequence[Fragmento], texto_fuente: object) -> Afirmacion | None:
    """La frase como «respaldada» si es una oración completa copiada de sus fragmentos; si no, None (la juzga el LLM)."""
    # Una pregunta no afirma nada: que sea literal no la vuelve un hecho.
    if not isinstance(texto_fuente, str) or "?" in frase.texto or len(frase.texto.split()) < LITERAL_MIN_PALABRAS:
        return None
    if "..." in frase.texto or "…" in frase.texto:  # `_localizar_cita` une trozos: ahí la frase no es literal
        return None
    if not oracion_usable(frase.texto):  # restos de un mapa o una tabla: son literales, pero no los aprueba el código
        return None
    cita = _localizar_cita(frase.texto, fragmentos)
    if cita is None or not _es_oracion_completa(texto_fuente, cita["inicio"], cita["fin"]):
        return None
    return Afirmacion("a1", slide, recortar_texto(frase.texto), "factual", "respaldada", cita, MOTIVO_LITERAL)


def _resueltas_sin_llm(slide: int, campos: Mapping[str, str], fragmentos: Sequence[Fragmento], texto_fuente: object,
                       previas: Mapping[str, Afirmacion]) -> dict[int, Afirmacion]:
    """Número de frase -> veredicto que no necesita al modelo: el que ya tenía (misma frase) o el de una copia literal."""
    resueltas: dict[int, Afirmacion] = {}
    for f in frases_del_slide(campos):
        # `previas` va por texto completo: una frase recortada en el evento no coincide y se vuelve a juzgar.
        previa = previas.get(f.texto)
        if previa is not None and previa.veredicto in VEREDICTOS_REUTILIZABLES:
            resueltas[f.numero] = previa
        elif (literal := _literal_de_la_fuente(slide, f, fragmentos, texto_fuente)) is not None:
            resueltas[f.numero] = literal
    return resueltas


def _mensaje_usuario(slide: int, campos: Mapping[str, str], fragmentos: Sequence[str],
                     resueltas: Container[int] = ()) -> str:
    """Mensaje variable: número de slide, sus frases numeradas (con su campo) y los fragmentos asignados.

    Las frases `resueltas` no se piden: van como contexto, para que las demás se entiendan igual que antes."""
    frases = frases_del_slide(campos)
    lineas = [f"SLIDE: {slide}", ""]
    contexto = [f.texto for f in frases if f.numero in resueltas]
    if contexto:
        lineas += ["CONTEXTO (otras frases del slide, ya verificadas: no las juzgues):", *(f"- {t}" for t in contexto), ""]
    lineas.append("FRASES A VERIFICAR:")
    lineas += [f"{f.numero}. [{f.campo}] {f.texto}" for f in frases if f.numero not in resueltas]
    lineas += ["", "FRAGMENTOS DE LA FUENTE:"]
    # Los fragmentos se numeran para que el modelo los distinga, sin que cuenten para la cita.
    for i, fragmento in enumerate(fragmentos, start=1):
        lineas.append(f"[F{i}] {fragmento}")
    return "\n".join(lineas)


# Una frase a verificar en el mensaje de usuario: «1. [titulo] …» (ver `_mensaje_usuario`).
_FRASE_NUMERADA = re.compile(r"^\d+\. \[", re.M)


def contar_frases(usuario: str) -> int:
    """Frases a juzgar en un mensaje del revisor (mínimo 1): escala la reserva de salida del cliente (tanda A1)."""
    return max(1, len(_FRASE_NUMERADA.findall(usuario)))


_NOMBRE_IDIOMA = {"en": "inglés", "pt": "portugués", "es": "español"}
# Caracteres de la fuente que bastan para detectar su idioma (las primeras páginas).
IDIOMA_FUENTE_MUESTRA = 6000


def aviso_idioma(idioma_salida: object, texto_fuente: str) -> str:
    """Aviso para el FINAL del mensaje del revisor cuando las frases son traducción de la fuente (tanda A3c-1).

    La regla general vive en el prompt fijo, pero el revisor seguía rechazando traducciones «por no ser literales»
    (~8 hallazgos por run en la fuente CTRL). Decirle los dos idiomas concretos en cada pedido la vuelve explícita.
    Sin idioma de fuente detectable, o con el mismo idioma, no se agrega nada.
    """
    salida = str(idioma_salida or "").split("-")[0].casefold()
    fuente = detectar_idioma(texto_fuente[:IDIOMA_FUENTE_MUESTRA])
    if fuente is None or salida not in _NOMBRE_IDIOMA or salida == fuente:
        return ""
    de, a = _NOMBRE_IDIOMA[fuente], _NOMBRE_IDIOMA[salida]
    return (f"\n\nIDIOMAS: las frases están en {a} y los fragmentos en {de}: cada frase es una TRADUCCIÓN. "
            f"Juzga si dice lo mismo que los fragmentos, no si sus palabras aparecen en ellos. No marques una frase "
            f"como no respaldada por estar en {a} ni por no ser literal. La «cita» sí va copiada literal, en {de}.")


def _fragmentos_del_slide(brief: Brief, fuente: FuenteCargada, slide: int) -> list[Fragmento]:
    """Fragmentos que el estratega asignó al slide, en su orden (vacío si no hay ninguno)."""
    fragmentos = []
    # Mismo criterio que el redactor: el índice asignado es la posición en fuente.fragmentos.
    for i in brief.fragmentos_por_slide.get(slide, ()):
        if 0 <= i < len(fuente.fragmentos):
            fragmentos.append(fuente.fragmentos[i])
    return fragmentos


def pedir_al_revisor(cliente: ClienteLLM, max_tokens: int = MAX_TOKENS_REVISOR, lecciones: str = "") -> Pedir:
    """Función `Pedir` que usa el cliente real. Es el único punto que toca `pedir_json`.

    `lecciones` (opcional, plan A6) se pega al FINAL del mensaje de usuario (nunca en el system),
    para no romper el caché por prefijo de Groq. Es un único punto: cubre tanto el slide suelto
    como la llamada agrupada.
    """
    async def pedir(sistema: str, usuario: str) -> Mapping[str, Any]:
        """Envía el prompt al rol «revisor», con la cadena de modelos propia del rol, y devuelve el JSON validado."""
        mensajes = [{"role": "system", "content": sistema}, {"role": "user", "content": usuario + lecciones}]
        dato, _respuesta = await pedir_json(
            cliente, ROL_REVISOR, mensajes, _validar_respuesta,
            max_tokens=max_tokens, permitir_fallback=None, extra=EXTRA_REVISOR,
            unidades=contar_frases(usuario))
        return dato
    return pedir


# De la más a la menos severa: si el modelo juzga dos veces la misma frase, manda la primera de esta lista.
_SEVERIDAD = ("contradice", "no_respaldada", "parcialmente_respaldada", "no_verificada", "respaldada", "no_aplica")


def _juzgadas(crudas: list, slide: int, frases: Sequence[Frase],
              fragmentos: Sequence[Fragmento], todos: Sequence[Fragmento] = ()) -> dict[int, Afirmacion]:
    """Número de frase -> su juicio. Lo que no apunte a una frase del slide se ignora."""
    textos = {f.numero: f.texto for f in frases}
    juicios: dict[int, Afirmacion] = {}
    for crudo in crudas:
        n = _numero_slide(crudo.get("frase")) if isinstance(crudo, Mapping) else None
        if n not in textos:
            log.warning("Juicio ignorado (slide %d): no señala una de sus frases: %r", slide, str(crudo)[:200])
            continue
        # El id definitivo se asigna al final, cuando se sabe cuántas hay.
        nuevo = _normalizar_afirmacion(crudo, slide, 1, fragmentos, textos[n], todos)
        previo = juicios.get(n)
        if previo is None or _SEVERIDAD.index(nuevo.veredicto) < _SEVERIDAD.index(previo.veredicto):
            juicios[n] = nuevo
    return juicios


async def _pedir_slide(pedir: Pedir, sistema: str, slide: int, campos: Mapping[str, str],
                       fragmentos: Sequence[Fragmento], resueltas: Container[int] = ()) -> list:
    """Pide un slide solo y devuelve sus juicios crudos."""
    respuesta = await pedir(sistema, _mensaje_usuario(slide, campos, [f.texto for f in fragmentos], resueltas))
    crudas = _crudas_por_slide(respuesta, [slide]).get(slide)
    # Sin la lista esperada, la respuesta no sirve y se corta con un error claro.
    if not isinstance(crudas, list):
        raise AgenteError("revisor_respuesta_invalida", f"El revisor no devolvió «afirmaciones» para el slide {slide}.")
    return crudas


async def _pedir_slide_seguro(pedir: Pedir, sistema: str, slide: int, campos: Mapping[str, str],
                              fragmentos: Sequence[Fragmento], resueltas: Container[int] = ()) -> list:
    """Como `_pedir_slide`, pero si el modelo no da una respuesta válida devuelve [] en vez de cortar el run.

    Las frases quedan sin juicio y el llamador abre un `hallazgo_sin_verificar`: el run termina pidiendo una
    persona, nunca con `run_error`. Una respuesta mala del revisor (JSON roto, cupo agotado) no debe tirar abajo
    todo el trabajo del estratega, el redactor y el arte.
    """
    try:
        return await _pedir_slide(pedir, sistema, slide, campos, fragmentos, resueltas)
    except AgenteError as exc:
        log.warning("Slide %d: el revisor no dio una respuesta válida (%s); queda sin verificar: %s",
                    slide, exc.codigo, exc.mensaje)
        return []


def _pedido_de_cita(numeros: Sequence[int]) -> str:
    """Final del mensaje para volver a pedir las citas que no eran literales (va en el usuario: no rompe el caché)."""
    lista = ", ".join(str(n) for n in numeros)
    return (f"\n\nCITAS A CORREGIR: la «cita» de las frases {lista} no se pudo usar (era larga, unía trozos con «...» "
            f"o no era copia literal). Devuelve SOLO esas frases, cada una con UNA sola cita CONTINUA copiada letra por "
            f"letra de un fragmento, de hasta {CITA_MAX_CHARS} caracteres: la oración que mejor respalda o contradice "
            f"la idea principal de la frase. Si ninguna oración sirve sola, juzga de nuevo la frase.")


async def _reintentar_citas(pedir: Pedir, sistema: str, slide: int, campos: Mapping[str, str],
                            fragmentos: Sequence[Fragmento], frases: Sequence[Frase],
                            juicios: dict[int, Afirmacion], todos: Sequence[Fragmento] = ()) -> dict[int, Afirmacion]:
    """Una cita que no era literal deja la frase en «no_verificada» aunque esté bien: se pide UNA vez más, solo por
    esas frases, una única cita continua. El juicio nuevo reemplaza al viejo solo si trae una cita que vale (o un
    veredicto que no necesita cita para abrir hallazgo); si no, queda el de antes. Sin cambios de contrato."""
    rechazadas = [n for n, a in sorted(juicios.items())
                  if a.veredicto == "no_verificada" and a.motivo.startswith(MOTIVO_CITA_NO_LITERAL)]
    if not rechazadas:
        return juicios
    # Solo viajan las frases con la cita rechazada; las demás van como contexto (CR4-1).
    otras = {f.numero for f in frases} - set(rechazadas)
    usuario = _mensaje_usuario(slide, campos, [f.texto for f in fragmentos], otras) + _pedido_de_cita(rechazadas)
    try:
        crudas = _crudas_por_slide(await pedir(sistema, usuario), [slide]).get(slide) or []
    except AgenteError as exc:
        log.warning("Slide %d: no se pudo volver a pedir las citas (%s): %s", slide, exc.codigo, exc.mensaje)
        return juicios
    nuevas = _juzgadas(crudas, slide, [f for f in frases if f.numero in rechazadas], fragmentos, todos)
    mejores = {n: a for n, a in nuevas.items() if a.veredicto != "no_verificada"}
    log.info("Slide %d: %d de %d citas recuperadas al pedirlas de nuevo", slide, len(mejores), len(rechazadas))
    return {**juicios, **mejores}


async def _verificar_grupo(pedir: Pedir, sistema: str, grupo: Sequence[tuple[int, Mapping[str, str], list]],
                           primer_numero: int, todos: Sequence[Fragmento] = (),
                           resueltas: Mapping[int, Mapping[int, Afirmacion]] | None = None) -> list[tuple[list[Afirmacion], list[Frase]]]:
    """Verifica varios slides en UNA llamada; por slide, en el orden del grupo: (afirmaciones, frases sin juicio).

    Cada slide lleva sus propios fragmentos y su cita se ubica solo en ellos (la evidencia sigue acotada).
    Si a un slide le falta el juicio de alguna frase (o el modelo lo omite entero), se pide una vez más él
    solo; lo que ya estaba juzgado no se pisa, así un segundo intento no puede ablandar un veredicto.
    `resueltas` (CR4-1): por slide, las frases que ya tienen veredicto; un slide sin frases pendientes no se pide.
    """
    resueltas = resueltas or {}
    pendientes = [g for g in grupo if len(resueltas.get(g[0], {})) < len(frases_del_slide(g[1]))]
    por_slide: dict[int, list] = {}
    if len(pendientes) > 1:
        usuario = SEPARADOR_SLIDES.join(
            _mensaje_usuario(slide, campos, [f.texto for f in fragmentos], resueltas.get(slide, {}))
            for slide, campos, fragmentos in pendientes)
        try:
            por_slide = _crudas_por_slide(await pedir(sistema, usuario), [slide for slide, _, _ in pendientes])
        except AgenteError as exc:
            # La llamada agrupada no fue válida: no se tira el run, se revisa cada slide por separado (más abajo).
            log.warning("La llamada agrupada del revisor no fue válida (%s); se revisa cada slide por separado: %s",
                        exc.codigo, exc.mensaje)
            por_slide = {}
    resultado = []
    numero = primer_numero
    # En el orden del grupo (no en el que respondió el modelo), para que los ids sean deterministas.
    for slide, campos, fragmentos in grupo:
        frases = frases_del_slide(campos)
        previas = resueltas.get(slide, {})
        por_juzgar = [f for f in frases if f.numero not in previas]  # el modelo no puede opinar de las resueltas
        if len(pendientes) == 1 and por_juzgar:
            crudas = await _pedir_slide_seguro(pedir, sistema, slide, campos, fragmentos, previas)
        else:
            crudas = por_slide.get(slide, [])
        juicios = {**previas, **_juzgadas(crudas, slide, por_juzgar, fragmentos, todos)}
        # Un slide omitido en el grupo todavía no se pidió solo; uno incompleto merece un segundo intento.
        if len(juicios) < len(frases):
            log.warning("Slide %d: %d de %d frases con veredicto; se pide de nuevo por separado",
                        slide, len(juicios), len(frases))
            otra = _juzgadas(await _pedir_slide_seguro(pedir, sistema, slide, campos, fragmentos, previas), slide,
                             por_juzgar, fragmentos, todos)
            juicios = {**otra, **juicios}
        juicios = await _reintentar_citas(pedir, sistema, slide, campos, fragmentos, frases, juicios, todos)
        log.info("Revisor, slide %d: %d de %d frases con veredicto", slide, len(juicios), len(frases))
        if numero + len(juicios) - 1 > MAX_AFIRMACIONES_RUN:
            raise AgenteError("demasiadas_afirmaciones", f"No caben más de {MAX_AFIRMACIONES_RUN} afirmaciones.")
        ordenadas = [juicios[n] for n in sorted(juicios)]
        afirmaciones = [replace(a, afirmacion_id=f"a{numero + i}") for i, a in enumerate(ordenadas)]
        resultado.append((afirmaciones, [f for f in frases if f.numero not in juicios]))
        numero += len(afirmaciones)
    return resultado


def hallazgo_sin_verificar(slide: int, frase: Frase) -> Hallazgo:
    """Una frase de la que no se obtuvo veredicto. Responsable «estratega»: hoy nadie corrige eso solo, así que
    el ciclo escala y lo tiene que mirar una persona (no se reescribe un texto que nadie juzgó)."""
    return crear_hallazgo(
        "fidelidad", "mayor", slide, f"Sin verificar («{frase.campo}»): {frase.texto}",
        "El revisor no dio un veredicto sobre esta frase, tampoco al pedir el slide por separado.",
        "Compara a mano esta frase con la fuente antes de aprobar.", "estratega")


def _agrupar(verificables: Sequence[tuple[int, Mapping[str, str], list]], resueltas: Mapping[int, Mapping[int, Afirmacion]],
             maximo: int) -> list[tuple[list, int]]:
    """Grupos en orden, con hasta `maximo` slides pendientes cada uno, y cuántos pendientes tiene cada grupo."""
    grupos: list[tuple[list, int]] = []
    actual: list = []
    pendientes = 0
    for v in verificables:
        pendiente = len(resueltas[v[0]]) < len(frases_del_slide(v[1]))
        if pendiente and pendientes == maximo:
            grupos.append((actual, pendientes))
            actual, pendientes = [], 0
        actual.append(v)
        pendientes += pendiente
    return [*grupos, (actual, pendientes)] if actual else grupos


async def revisar_fidelidad(cliente: ClienteLLM, brief: Brief, fuente: FuenteCargada,
                            textos: Sequence[TextoSlide], pedir: Pedir | None = None,
                            slides_por_llamada: int | None = None, lecciones: str = "",
                            previas: Mapping[int, Mapping[str, Afirmacion]] | None = None) -> ResultadoFidelidad:
    """Revisa la fidelidad de todos los slides con texto y devuelve afirmaciones, hallazgos y sello.

    `pedir` permite inyectar un falso en los tests; por defecto se usa el cliente real (rol «revisor»).
    `slides_por_llamada`: cuántos slides van en cada llamada. Sin valor, el cliente real usa
    `SLIDES_POR_LLAMADA` (config) y un `pedir` inyectado usa 1 (una llamada por slide, como antes).
    `previas` (CR4-1): por slide, texto de la frase -> su último veredicto. Una frase idéntica lo conserva y una copia
    literal de la fuente la aprueba el código: solo el resto va al modelo (sin nada pendiente, no hay llamada).
    """
    if slides_por_llamada is None:
        slides_por_llamada = SLIDES_POR_LLAMADA if pedir is None else 1
    slides_por_llamada = max(1, slides_por_llamada)
    pedir_inyectado = pedir
    sistema = _prompt_sistema()
    afirmaciones: list[Afirmacion] = []
    hallazgos: list[Hallazgo] = []
    sin_fragmentos = 0
    incompletos = 0
    # Primero se juntan los slides verificables, en orden; después se revisan en grupos.
    verificables: list[tuple[int, Mapping[str, str], list]] = []
    for t in textos:
        slide = leer_campo(t, "slide", leer_campo(t, "numero"))
        campos = leer_campo(t, "campos", {})
        if not isinstance(campos, Mapping) or not any(isinstance(v, str) and v.strip() for v in campos.values()):
            continue
        fragmentos = _fragmentos_del_slide(brief, fuente, slide)
        # Sin fragmentos asignados no hay contra qué verificar: se anota en el sello y se sigue.
        if not fragmentos:
            sin_fragmentos += 1
            continue
        verificables.append((slide, campos, fragmentos))
    verificados = len(verificables)
    resueltas = {s: _resueltas_sin_llm(s, campos, fragmentos, getattr(fuente, "texto", None), (previas or {}).get(s, {}))
                 for s, campos, fragmentos in verificables}
    ahorradas = [a for r in resueltas.values() for a in r.values()]
    if ahorradas:
        literales = sum(a.motivo == MOTIVO_LITERAL for a in ahorradas)
        log.info("Revisor: %d de %d frases sin LLM (%d ya juzgadas, %d literales)", len(ahorradas),
                 sum(len(frases_del_slide(c)) for _, c, _ in verificables), len(ahorradas) - literales, literales)
    # Un grupo a la vez: respeta el límite de tokens por minuto y deja ids deterministas. El cupo del grupo cuenta solo
    # los slides con frases pendientes: los resueltos no ocupan lugar en la llamada.
    for grupo, con_llamada in _agrupar(verificables, resueltas, slides_por_llamada):
        # Una llamada agrupada devuelve más afirmaciones: el tope de salida crece con el grupo (hasta el doble).
        pedir = pedir_inyectado or pedir_al_revisor(cliente, MAX_TOKENS_REVISOR * max(1, min(con_llamada, 2)), lecciones)
        por_slide = await _verificar_grupo(pedir, sistema, grupo, len(afirmaciones) + 1, fuente.fragmentos, resueltas)
        for (slide, campos, fragmentos), (nuevas, sin_juicio) in zip(grupo, por_slide):
            if sin_juicio:
                incompletos += 1
                hallazgos += [hallazgo_sin_verificar(slide, frase) for frase in sin_juicio]
            afirmaciones += nuevas
            hallazgos_slide = [h for h in map(hallazgo_de_afirmacion, nuevas) if h is not None]
            # Control por código de las cifras, sin repetir lo que el LLM ya marcó.
            hallazgos_slide += hallazgos_por_cifras(slide, campos, [f.texto for f in fragmentos], hallazgos_slide)
            hallazgos += hallazgos_slide
    factuales = [a for a in afirmaciones if a.clasificacion == "factual"]
    sello = {
        "slides_verificados": verificados - incompletos,
        "slides_sin_fragmentos": sin_fragmentos,
        "afirmaciones_factuales": len(factuales),
        "respaldadas": sum(a.veredicto == "respaldada" for a in factuales),
        "no_verificadas": sum(a.veredicto == "no_verificada" for a in factuales),
        "hallazgos": len(hallazgos),
    }
    return ResultadoFidelidad(afirmaciones, ordenar_hallazgos(hallazgos), sello)