"""Director creativo de pósters (RM1-d4): el mismo Director del video, UNA llamada al LLM con seis roles.

Decisión con Frank (2026-12-11): un solo agente para video y pósters en vez de estratega + redactor + revisor. Acá el
Director SÍ escribe (título, bajada, cuándo, dónde, oferta, CTA…).
Decisión con Frank (2026-12-14): **fidelidad donde hay datos, libertad donde hay creatividad.** Solo los datos críticos
(cuándo, dónde, oferta) traen una CITA copiada de la fuente; título, bajada, quién y CTA se escriben libres, pero toda
cifra que digan tiene que estar en la fuente.

Revisor = código, sin otra llamada:
- Estructura (campo que la plantilla no tiene, largo, obligatorios, cita de un dato crítico que falta): se le
  devuelven los motivos al modelo UNA vez (`pedir_json`); si sigue sin cumplir, AgenteError.
- Fidelidad: la cita de cada dato crítico se ubica literal en la fuente con `ubicar_hecho` (así
  `fuente.texto[inicio:fin] == cita`) y cada cifra y cada palabra del dato tiene que estar en ella; en los campos
  libres, cada cifra tiene que aparecer en la fuente. Lo que no cuadra NO se reintenta: queda como hallazgo (rojo)
  para que lo vea una persona.
El QR, la atribución, la licencia y el sello los pone el código (la plantilla los marca `calculado` o `usuario`).
"""

import json
import re
import unicodedata
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from typing import Any

from app.agentes.cliente_llm import ClienteLLM
from app.agentes.comun import cargar_prompt, pedir_json
from app.agentes.director_video import _AvisoRoles, roles_en
from app.agentes.verificar_hechos import HechoUbicado, ubicar_hecho
from app.fuentes.cargador_fuente import FuenteCargada

# Especialidades del póster, en el orden en que el modelo las anota (un chip por rol en la interfaz).
ROLES_POSTER = ("mensaje", "redaccion", "datos", "jerarquia", "plataforma", "accesibilidad")
OBJETIVOS = ("evento", "mensaje_central", "promocion")
MAX_TOKENS_POSTER = 900
# La fuente viaja entera hasta este presupuesto (fragmentos en orden); lo que sobra no se ve. Un póster es UN mensaje.
PRESUPUESTO_FUENTE_CHARS = 9_000
# Datos que llevan cita y que el revisor compara palabra por palabra con ella (SPEC: fecha, hora, lugar y oferta).
CAMPOS_CRITICOS = frozenset({"cuando", "donde", "oferta"})

_CIFRA = re.compile(r"\d+(?:[.,:]\d+)*")
_PALABRA = re.compile(r"[^\W\d_]{3,}")


@dataclass(frozen=True)
class CampoPoster:
    """Un campo de texto de la plantilla que escribe el Director."""

    nombre: str
    longitud_max: int
    obligatorio: bool


@dataclass(frozen=True)
class Hallazgo:
    campo: str
    motivo: str
    # cita_no_literal (no verificada: rojo sin hallazgo), dato_no_respaldado, cifra_sin_fuente o dato_faltante.
    tipo: str = "dato_no_respaldado"


@dataclass(frozen=True)
class ResultadoPoster:
    textos: dict[str, str]
    citas: dict[str, HechoUbicado]  # solo las citas (de datos críticos) ubicadas en la fuente
    hallazgos: tuple[Hallazgo, ...]  # vacío = verde (incluye los datos críticos obligatorios que la fuente no trae)
    roles: tuple[tuple[str, str], ...]
    modelo: str
    fallback: bool


def campos_de_la_ficha(ficha: Mapping[str, Any]) -> list[CampoPoster]:
    """Campos de texto que escribe el LLM (origen `llm`), en el orden de la plantilla."""
    campos = []
    for c in ficha["slides"][0]["campos"]:
        if c.get("tipo") == "texto" and c.get("origen_valor") == "llm":
            campos.append(CampoPoster(c["nombre"].strip("{}"), int(c["longitud_max"]), bool(c.get("obligatorio"))))
    return campos


def texto_de_fuente(fuente: FuenteCargada, presupuesto: int = PRESUPUESTO_FUENTE_CHARS) -> str:
    """Los fragmentos en orden mientras entren en el presupuesto (al menos el primero, recortado si hace falta)."""
    partes, usados = [], 0
    for f in fuente.fragmentos:
        if usados + len(f.texto) > presupuesto:
            if not partes:
                partes.append(f.texto[:presupuesto])
            break
        partes.append(f.texto)
        usados += len(f.texto)
    return "\n\n".join(partes)


def construir_mensajes(
    objetivo: str, campos: list[CampoPoster], fuente: FuenteCargada, idioma: str
) -> list[dict[str, str]]:
    """Prompt fijo primero (system) y lo variable al final (user), por el caché de Groq."""
    lista = "\n".join(
        f"{c.nombre} ({'obligatorio' if c.obligatorio else 'opcional'}, máximo {c.longitud_max} caracteres"
        f"{', dato crítico: con cita' if c.nombre in CAMPOS_CRITICOS else ''})"
        for c in campos
    )
    usuario = (
        f"Objetivo del póster: {objetivo}\n"
        f"Idioma: {idioma}\n\n"
        f"Campos de la plantilla:\n{lista}\n\n"
        f"Fuente:\n<<<\n{texto_de_fuente(fuente)}\n>>>"
    )
    return [
        {"role": "system", "content": cargar_prompt("director_poster")},
        {"role": "user", "content": usuario},
    ]


def validar_estructura(dato: Any, campos: list[CampoPoster]) -> list[str]:
    """Motivos de forma (se le devuelven al modelo para que corrija). Vacío = la forma cumple."""
    if not isinstance(dato, dict) or not isinstance(dato.get("campos"), list):
        return ["la respuesta debe ser un objeto con la lista 'campos'"]
    por_nombre = {c.nombre: c for c in campos}
    motivos: list[str] = []
    vistos: set[str] = set()
    for i, e in enumerate(dato["campos"], start=1):
        nombre = e.get("campo") if isinstance(e, dict) else None
        if nombre not in por_nombre:
            motivos.append(f"campo {i}: 'campo' debe ser uno de {list(por_nombre)}")
            continue
        if nombre in vistos:
            motivos.append(f"campo {nombre}: aparece dos veces")
        vistos.add(nombre)
        texto = e.get("texto")
        if not isinstance(texto, str) or not texto.strip():
            motivos.append(f"campo {nombre}: 'texto' vacío")
        elif len(texto.strip()) > por_nombre[nombre].longitud_max:
            motivos.append(f"campo {nombre}: {len(texto.strip())} caracteres, el máximo es {por_nombre[nombre].longitud_max}")
        cita = e.get("cita")
        if nombre in CAMPOS_CRITICOS and (not isinstance(cita, str) or not cita.strip()):
            motivos.append(f"campo {nombre}: es un dato crítico y falta la 'cita' copiada de la fuente")
    for c in campos:
        # Un dato crítico que la fuente no trae NO se reintenta (el modelo lo inventaría): queda faltante, en rojo.
        if c.obligatorio and c.nombre not in vistos and c.nombre not in CAMPOS_CRITICOS:
            motivos.append(f"falta el campo obligatorio {c.nombre}")
    return motivos


def faltantes(dato: dict, campos: list[CampoPoster]) -> list[Hallazgo]:
    """Datos críticos obligatorios que el Director no escribió porque la fuente no los trae."""
    escritos = {e["campo"] for e in dato["campos"]}
    return [
        Hallazgo(c.nombre, f"la fuente no trae «{c.nombre}»: una persona tiene que completarlo", "dato_faltante")
        for c in campos
        if c.obligatorio and c.nombre in CAMPOS_CRITICOS and c.nombre not in escritos
    ]


def _sin_tildes(texto: str) -> str:
    return "".join(ch for ch in unicodedata.normalize("NFD", texto.lower()) if unicodedata.category(ch) != "Mn")


def _cifras(texto: str) -> set[str]:
    """Cifras normalizadas: «18:00» y «18.00» cuentan igual; «1.500» y «1500» también."""
    return {re.sub(r"[.,:]", "", c) for c in _CIFRA.findall(texto)}


def cifras_sueltas(texto: str, en: str) -> list[str]:
    """Las cifras de `texto` que no están en `en`."""
    return sorted(_cifras(texto) - _cifras(en))


def respaldo_del_dato(campo: str, texto: str, cita: str) -> list[str]:
    """Lo que el texto dice y la cita no respalda: cifras siempre; en datos críticos, también palabras."""
    motivos = []
    faltan = cifras_sueltas(texto, cita)
    if faltan:
        motivos.append(f"la cifra {', '.join(faltan)} no está en la cita")
    if campo in CAMPOS_CRITICOS:
        en_cita = set(_PALABRA.findall(_sin_tildes(cita)))
        sueltas = [p for p in _PALABRA.findall(_sin_tildes(texto)) if p not in en_cita]
        if sueltas:
            motivos.append(f"dato crítico: «{', '.join(sueltas)}» no está en la cita")
    return motivos


def revisar(dato: dict, fuente: FuenteCargada) -> tuple[dict[str, str], dict[str, HechoUbicado], list[Hallazgo]]:
    """Revisor por código (sin LLM): ubica la cita de cada dato crítico y compara el dato con ella; en los campos
    libres, solo que sus cifras estén en la fuente."""
    textos: dict[str, str] = {}
    citas: dict[str, HechoUbicado] = {}
    hallazgos: list[Hallazgo] = []
    for e in dato["campos"]:
        campo, texto = e["campo"], e["texto"].strip()
        textos[campo] = texto
        if campo not in CAMPOS_CRITICOS:
            faltan = cifras_sueltas(texto, fuente.texto)
            if faltan:
                hallazgos.append(Hallazgo(campo, f"la cifra {', '.join(faltan)} no está en la fuente", "cifra_sin_fuente"))
            continue
        ubicada = ubicar_hecho(e["cita"], fuente.fragmentos)
        if ubicada is None:
            hallazgos.append(Hallazgo(campo, "la cita no aparece literal en la fuente", "cita_no_literal"))
            continue
        citas[campo] = ubicada
        hallazgos += [Hallazgo(campo, m) for m in respaldo_del_dato(campo, texto, ubicada.texto)]
    return textos, citas, hallazgos


async def dirigir_poster(
    cliente: ClienteLLM,
    fuente: FuenteCargada,
    ficha: Mapping[str, Any],
    *,
    objetivo: str,
    idioma: str = "es",
    al_rol: Callable[[str, str], None] | None = None,
) -> ResultadoPoster:
    """Pide los textos del póster (1 llamada, un reintento si la forma no cumple) y los revisa por código.

    `al_rol(rol, nota)` (opcional) se llama en vivo cuando el modelo anota cada especialidad.
    Lanza AgenteError (forma inválida tras el reintento) o LLMError (cliente). Una cita o un dato que no cuadra NO
    lanza: vuelve en `hallazgos` para que una persona decida.
    """
    if objetivo not in OBJETIVOS:
        raise ValueError(f"objetivo debe ser uno de {OBJETIVOS}")
    campos = campos_de_la_ficha(ficha)
    dato, resp = await pedir_json(
        cliente,
        "estratega",
        construir_mensajes(objetivo, campos, fuente, idioma),
        lambda d: validar_estructura(d, campos),
        max_tokens=MAX_TOKENS_POSTER,
        permitir_fallback=True,
        reintentos=1,
        al_fragmento=_AvisoRoles(al_rol, ROLES_POSTER) if al_rol else None,
    )
    textos, citas, hallazgos = revisar(dato, fuente)
    hallazgos += faltantes(dato, campos)
    roles = tuple(roles_en(json.dumps({"roles": dato.get("roles")}, ensure_ascii=False), ROLES_POSTER))
    return ResultadoPoster(textos, citas, tuple(hallazgos), roles, resp.modelo, resp.fallback)
