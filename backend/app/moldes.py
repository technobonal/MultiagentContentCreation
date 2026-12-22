"""Moldes: slides especiales que reemplazan a uno de desarrollo (dato gigante, comparación, lista). Sin LLM.

Quién hace qué:
- La ficha declara los moldes (`moldes`): en qué slides pueden ir y qué campos tienen.
- El estratega propone uno por slide, solo si el contenido lo pide (`guia_estratega`).
- Este módulo filtra lo propuesto (`elegir`) y arma la ficha efectiva del run (`ficha_con_moldes`). Desde ahí el
  redactor, el director de arte, el revisor y el corrector trabajan igual que siempre: solo ven otros campos.
- Si la fuente no alcanza para el molde, el slide vuelve a ser el de siempre (`motivo_no_sirve`). Nunca se inventa.
"""

import re
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass

# Lo que escribe el redactor en un campo cuando los fragmentos no dan para el molde.
NO_APLICA = "no aplica"


@dataclass(frozen=True)
class Guia:
    """Lo que leen los agentes: cuándo proponerlo (estratega) y cómo escribir cada campo (redactor)."""

    cuando: str
    como: str


GUIAS: dict[str, Guia] = {
    "dato": Guia(
        "la fuente da UNA cifra fuerte que se entiende sola (una duración, un porcentaje, una cantidad)",
        "dato gigante. «numero»: solo la cifra, con dígitos y su signo si lo tiene («15», «80 %»), tal como está en "
        "los fragmentos, sin la unidad. «titulo»: sigue a la cifra y empieza por su unidad («minutos por reunión»); "
        "no repitas la cifra. «cuerpo»: qué mide esa cifra.",
    ),
    "comparacion": Guia(
        "la fuente describe DOS cosas que se confunden o se contraponen, y dice algo propio de cada una",
        "comparación. «lado_a» y «lado_b»: solo el nombre de cada cosa, de una o dos palabras cortas. «texto_a» y "
        "«texto_b»: qué distingue a cada una, con la misma estructura en las dos. «titulo»: la diferencia.",
    ),
    "lista": Guia(
        "la fuente enumera cuatro o más requisitos, partes o recomendaciones del mismo nivel",
        "lista para marcar. «punto_1» a «punto_4»: cuatro elementos distintos que estén en los fragmentos, cortos y "
        "con la misma estructura, sin numerarlos. «titulo»: de qué es la lista, sin decir cuántos son.",
    ),
    "carta": Guia(
        "la fuente presenta UNA herramienta, producto, concepto o protagonista con tres rasgos propios",
        "carta coleccionable. «titulo»: solo el nombre de esa cosa, de una a tres palabras. «rasgo_1» a «rasgo_3»: "
        "tres rasgos distintos que estén en los fragmentos, cortos, sin números inventados. «cuerpo»: lo que mejor "
        "hace, en una frase.",
    ),
}

# Campos que solos no dicen nada: se leen unidos al que les sigue («15» + «minutos por reunión»).
_UNIONES = (("numero", "titulo", " "), ("lado_a", "texto_a", ": "), ("lado_b", "texto_b", ": "))
_DIGITOS = re.compile(r"\d+")


def unir_campos(campos: Mapping[str, str]) -> dict[str, str]:
    """Los campos como los lee una persona: «15» y «minutos» son una sola afirmación. Lo usan el revisor (para juzgar
    una frase con sentido) y el video. Un slide sin campos de molde sale igual."""
    salida = dict(campos)
    for corto, largo, nexo in _UNIONES:
        if salida.get(corto) and salida.get(largo):
            salida[largo] = f"{salida[corto]}{nexo}{salida[largo]}"
            del salida[corto]
    return salida


def unir_textos(textos: Mapping[tuple[int, str], str]) -> dict[tuple[int, str], str]:
    """`unir_campos` para los textos de todo el carrusel, indexados por (slide, campo)."""
    por_slide: dict[int, dict[str, str]] = {}
    for (slide, campo), texto in textos.items():
        por_slide.setdefault(slide, {})[campo] = texto
    return {(s, c): t for s, campos in por_slide.items() for c, t in unir_campos(campos).items()}


def disponibles(ficha: dict, permitidos: Collection[str] | None, ocupados: Collection[int] = ()) -> dict[str, list[int]]:
    """Molde -> slides donde puede ir. `permitidos` es lo que dejó la persona (None = todos); un slide con foto propia
    (`ocupados`) no se toca: los moldes no llevan foto y la persona la eligió para ese lugar."""
    salida = {}
    for molde in ficha.get("moldes") or []:
        slides = [n for n in molde["slides"] if n not in ocupados]
        if slides and (permitidos is None or molde["id"] in permitidos):
            salida[molde["id"]] = slides
    return salida


def guia_estratega(posibles: Mapping[str, Sequence[int]]) -> str:
    """Bloque variable del mensaje del estratega; vacío si no hay moldes para ofrecer."""
    if not posibles:
        return ""
    lineas = "\n".join(
        f"- \"{id_}\" (slides {', '.join(map(str, slides))}): {GUIAS[id_].cuando}" for id_, slides in posibles.items()
    )
    return (
        "\n\nMoldes opcionales. Un slide puede llevar además \"molde\" con uno de estos valores, solo si el índice "
        f"muestra que el contenido lo pide; si no, no lo pongas. No repitas el mismo molde en dos slides.\n{lineas}"
    )


def elegir(propuestos: Mapping[int, object], posibles: Mapping[str, Sequence[int]],
           textos: Mapping[int, str]) -> dict[int, str]:
    """Los moldes que quedan: existen, van en ese slide, no se repiten y, para el dato, sus fragmentos traen una cifra.
    `textos` son los fragmentos completos de cada slide (el estratega solo vio el comienzo de cada uno)."""
    elegidos: dict[int, str] = {}
    for slide in sorted(propuestos):
        molde = propuestos[slide]
        if not isinstance(molde, str) or slide not in posibles.get(molde, ()) or molde in elegidos.values():
            continue
        if molde == "dato" and not _DIGITOS.search(textos.get(slide, "")):
            continue
        elegidos[slide] = molde
    return elegidos


def ficha_con_moldes(ficha: dict, elegidos: Mapping[int, str]) -> dict:
    """Copia de la ficha con los campos y el fondo del molde en cada slide elegido (la original no se modifica)."""
    if not elegidos:
        return ficha
    por_id = {m["id"]: m for m in ficha["moldes"]}
    slides = [
        {**s, "fondo": por_id[molde]["fondo"], "campos": por_id[molde]["campos"], "molde": molde}
        if (molde := elegidos.get(s["numero"])) else s
        for s in ficha["slides"]
    ]
    return {**ficha, "slides": slides}


def guia_redactor(slide: dict, corrigiendo: bool = False) -> str:
    """Línea del mensaje del redactor para un slide con molde; vacía en los demás. Al corregir ya no puede renunciar
    al molde (el slide está dibujado): tiene que arreglar el texto."""
    molde = slide.get("molde")
    if molde not in GUIAS:
        return ""
    escape = "" if corrigiendo else (
        f" Si los fragmentos no alcanzan para llenar TODOS los campos sin inventar, escribe «{NO_APLICA}» en cada campo."
    )
    return f"Formato de este slide: {GUIAS[molde].como}{escape}\n"


def motivo_no_sirve(slide: dict, campos: Mapping[str, str], fragmentos: str) -> str | None:
    """Por qué este texto no se puede mostrar en el molde (None = sirve)."""
    if any(t.strip().strip(".").casefold() == NO_APLICA for t in campos.values()):
        return "los fragmentos no alcanzan para llenarlo"
    if slide.get("molde") == "dato":
        cifras = _DIGITOS.findall(campos.get("numero", ""))
        if not cifras or not set(cifras) <= set(_DIGITOS.findall(fragmentos)):
            return "la cifra no está en los fragmentos"
    return None


def payload_moldes(elegidos: Mapping[int, str]) -> dict:
    """La parte `moldes` de `plantilla_elegida`; vacía si no hay ninguno (el campo es opcional)."""
    return {"moldes": [{"slide": s, "molde": m} for s, m in sorted(elegidos.items())]} if elegidos else {}
