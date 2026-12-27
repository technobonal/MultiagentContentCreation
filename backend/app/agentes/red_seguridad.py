"""Escalera de corrección, paso 3: la red de seguridad (2026-12-22, pedido de Frank).

«Que lo corrija el agente» siempre tiene que terminar con el slide arreglado. Los pasos 1 y 2 son del corrector
(LLM): la reescritura normal y una estricta. Si el revisor sigue marcando el slide, o el corrector falla, este
módulo lo arregla con CÓDIGO, sin inventar nada:

  1. Quita del slide las frases que el revisor marcó (lo que la fuente no respalda) y deja el resto.
  2. Si un campo obligatorio queda vacío, lo llena con una oración LITERAL de los fragmentos del slide (cita ubicada
     en la fuente: `fuente.texto[inicio:fin] == cita`). Si la fuente NO está confirmada en el idioma del carrusel, esa
     oración queda «a_traducir»: el corrector la traduce con un pedido mínimo (run_d8f34f81 pegó «MOTOR CITY DUBAI…»
     en inglés en un carrusel en español). Solo sirve una oración que se entienda sola (run_6b3f2657 publicó los restos
     de un mapa): si no hay ninguna, el campo queda como estaba y decide la persona. Nunca se copia una frase de otro campo: el slide quedaba repetido.

Funciones puras: reciben los textos, los hallazgos y los fragmentos; devuelven el `TextoSlide` nuevo y qué se hizo.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

from app.agentes.frases import separar_campo
from app.agentes.redactor import TextoSlide, recortar_a_limite
from app.agentes.revisor_codigo import oracion_usable
from app.agentes.verificar_hechos import ubicar_hechos

MODELO = "red_de_seguridad"  # queda en TextoSlide.modelo: el slide lo arregló el código, no un LLM
_CLAVE_CHARS = 40  # una frase se reconoce en la evidencia por su comienzo (la evidencia puede venir recortada)
_CIFRA = re.compile(r"\d[\d.,]*%?")
_CAMPO_CITADO = re.compile(r"«([^»]+)»")
_LITERAL_MIN = 12  # una oración literal más corta no dice nada útil


@dataclass(frozen=True)
class Arreglo:
    """Resultado de la red: el slide nuevo y, por campo, qué se hizo («quitada», «literal», «a_traducir» o «sin_cambio»).
    `a_traducir`: campo -> oración literal de la fuente (en otro idioma) que el corrector debe traducir."""

    texto: TextoSlide
    acciones: dict[str, str]
    a_traducir: dict[str, str]


def _norm(texto: str) -> str:
    return " ".join(str(texto).split()).casefold()


def frases_marcadas(campos: Mapping[str, str], hallazgos: Iterable[Mapping[str, Any]]) -> dict[str, set[str]]:
    """Por campo, las frases que el revisor señaló. Se reconocen por su comienzo dentro de la evidencia o la
    explicación; si no aparece ninguna, por una cifra citada en un campo nombrado («titulo»: la cifra 40%…)."""
    pistas = [(_norm(h.get("evidencia", "")) + " " + _norm(h.get("explicacion", "")), h) for h in hallazgos]
    marcadas: dict[str, set[str]] = {}
    for nombre, texto in campos.items():
        for frase in separar_campo(texto or ""):
            clave = _norm(frase)[:_CLAVE_CHARS]
            if clave and any(clave in pista for pista, _ in pistas):
                marcadas.setdefault(nombre, set()).add(frase)
    if marcadas:
        return marcadas
    for pista, h in pistas:  # hallazgos de cifras del revisor: nombran el campo y la cifra, no la frase
        evidencia = str(h.get("evidencia", ""))
        nombres = {n.strip().strip("{}") for n in _CAMPO_CITADO.findall(evidencia)}
        cifras = set(_CIFRA.findall(evidencia))
        for nombre in nombres & set(campos):
            for frase in separar_campo(campos[nombre] or ""):
                if cifras & set(_CIFRA.findall(frase)):
                    marcadas.setdefault(nombre, set()).add(frase)
    return marcadas


def _sin_marcadas(texto: str, marcadas: set[str]) -> str:
    """El campo sin las frases marcadas, línea por línea (una lista conserva sus renglones)."""
    lineas = []
    for linea in texto.splitlines():
        frases = separar_campo(linea)
        quedan = [f for f in frases if f not in marcadas]
        if len(quedan) == len(frases):
            lineas.append(linea.strip())
        elif quedan:
            lineas.append(" ".join(quedan))
    return "\n".join(l for l in lineas if l)


def oracion_literal(fragmentos: Sequence[Any], maximo: int, usadas: set[str]) -> str | None:
    """La oración más larga que se entienda sola de los fragmentos que entra en `maximo`; si ninguna entra, la más corta recortada
    (siempre un prefijo literal). None si los fragmentos no tienen oraciones."""
    oraciones = [o for f in fragmentos for o in separar_campo(getattr(f, "texto", "")) if _norm(o) not in usadas]
    oraciones = [o for o in oraciones if sum(c.isalpha() for c in o) >= _LITERAL_MIN and oracion_usable(o)]
    if not oraciones:
        return None
    caben = [o for o in oraciones if len(o) <= maximo]
    if caben:
        return max(caben, key=len)
    return recortar_a_limite(min(oraciones, key=len), maximo)


def _que_tocar(campos: Mapping[str, str], hallazgos: list[Mapping[str, Any]]) -> dict[str, set[str]]:
    """Las frases marcadas. Si el cuerpo repite el título, la evidencia nombra los dos, pero solo sobra el cuerpo."""
    marcadas = frases_marcadas(campos, hallazgos)
    if "titulo" in marcadas and "cuerpo" in marcadas:
        otros = [h for h in hallazgos if h.get("dimension") != "variedad"]
        if "titulo" not in frases_marcadas(campos, otros):
            del marcadas["titulo"]
    return marcadas


def arreglar_slide(
    texto: TextoSlide,
    campos: Sequence[tuple[str, int]],
    obligatorios: set[str],
    hallazgos: Iterable[Mapping[str, Any]],
    fragmentos: Sequence[Any],
    mismo_idioma: bool,
    probadas: Iterable[str] = (),
) -> Arreglo | None:
    """Paso 3 de la escalera. None si no hay nada seguro que tocar: ninguna frase marcada
    reconocible, o ninguna oración de la fuente que sirva de reemplazo.
    `probadas`: oraciones de la fuente que ya se pusieron y el revisor volvió a marcar: se elige OTRA."""
    marcadas = _que_tocar(texto.campos, list(hallazgos))
    if not marcadas:
        return None
    nuevos = dict(texto.campos)
    acciones: dict[str, str] = {}
    for nombre in marcadas:
        nuevos[nombre] = _sin_marcadas(texto.campos.get(nombre, ""), marcadas[nombre])
        acciones[nombre] = "quitada"
    maximos = dict(campos)
    literales: list[str] = []
    a_traducir: dict[str, str] = {}
    usadas = {_norm(f) for t in (*texto.campos.values(), *nuevos.values()) for f in separar_campo(t or "")}
    usadas |= {_norm(o) for o in probadas}
    for nombre in [n for n in marcadas if not nuevos[n] and n in obligatorios]:
        literal = oracion_literal(fragmentos, maximos.get(nombre, 120), usadas)
        if not literal:  # nunca un campo vacío ni un texto que no se entiende: sigue marcado y decide la persona
            nuevos[nombre], acciones[nombre] = texto.campos.get(nombre, ""), "sin_cambio"
            continue
        usadas.add(_norm(literal))  # dos campos vacíos no reciben la misma oración
        literales.append(literal)
        nuevos[nombre] = literal
        if mismo_idioma:
            acciones[nombre] = "literal"
        else:
            acciones[nombre], a_traducir[nombre] = "a_traducir", literal
    if set(acciones.values()) == {"sin_cambio"}:
        return None
    ubicados, _ = ubicar_hechos(literales, list(fragmentos)) if literales else ([], [])
    nuevo = replace(texto, campos=nuevos, hechos=(*texto.hechos, *ubicados), modelo=MODELO, fallback=False)
    return Arreglo(nuevo, acciones, a_traducir)
