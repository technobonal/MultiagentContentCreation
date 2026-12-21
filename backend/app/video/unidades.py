"""La unidad que acompaña al número grande de un «dato» la decide el texto, no el modelo.

El Director propone «numero» y «unidad». El número ya se comprueba contra el texto (`corregir_dato`); acá se comprueba lo
que va al lado: «5 miles» donde el texto dice «5 millones» es un dato falso aunque el 5 esté bien. Todo es código: ante la
duda la unidad queda vacía (la frase entera, que está verificada, se lee igual debajo del número).
"""
from __future__ import annotations

import re
import unicodedata

from app.video.guion import cifras_con_lugar

UNIDAD_MAX = 12  # contracts/video/guion.schema.json

# Escalas: cambian el valor del número. Las abreviaturas en mayúscula se miran antes de pasar a minúsculas («M» no es «m»).
_ABREVIADAS = {"K": "mil", "k": "mil", "M": "millon", "MM": "millon", "mi": "millon", "bi": "bilhao"}
_ESCALAS = {"mil": "mil", "miles": "mil", "millon": "millon", "millones": "millon", "milhao": "millon", "milhoes": "millon",
            "billon": "billon", "billones": "billon", "bilhao": "bilhao", "bilhoes": "bilhao", "trilhao": "billon",
            "trilhoes": "billon"}
# Medidas con más de una forma de escribirse: todas las de un grupo valen lo mismo.
_GRUPOS = (
    "% porciento", "pp punto puntos ponto pontos", "s seg segs segundo segundos", "min mins minuto minutos",
    "h hs hr hrs hora horas", "dia dias", "sem semana semanas", "mes meses", "ano anos", "km kms kilometro kilometros quilometro quilometros",
    "m mt mts metro metros", "m2 m² mts2", "cm centimetro centimetros", "mm milimetro milimetros", "kg kgs kilo kilos kilogramo kilogramos quilo quilos",
    "g gr grs gramo gramos grama gramas", "l lt lts litro litros", "us$ usd u$s dolar dolares", "r$ brl real reales reais", "€ eur euro euros",
    "x vez veces vezes", "ha hectarea hectareas hectare hectares",
)
_GRUPO = {forma: grupo.split()[0] for grupo in _GRUPOS for forma in grupo.split()}
_PALABRA = re.compile(r"US\$|U\$S|R\$|[%$€]|[^\W\d_]+[2²³]?", re.IGNORECASE)
_CORTE = re.compile(r"\d|[.;:!?,()]")
_RANGO = re.compile(r"\s*(?:a|o|y|e|ou|-|–|—)\s*\d+(?:[.,]\d+)*")  # «de 5 a 11 personas»: la unidad es de los dos números
_POR_CIENTO = re.compile(r"\bpor\s*c(?:iento|ento)\b", re.IGNORECASE)
_NEXOS = frozenset("de del da do en em por cada al a ao para con com y e o ou que la el los las os as".split())


def _norma(palabra: str) -> str:
    # NFD y no NFKD: «m²» tiene que seguir distinto de «m».
    return "".join(c for c in unicodedata.normalize("NFD", palabra.casefold()) if not unicodedata.combining(c))


def _palabras(texto: str) -> list[str]:
    return _PALABRA.findall(_POR_CIENTO.sub("%", texto))


def _escala(palabra: str) -> str | None:
    return _ABREVIADAS.get(palabra) or _ESCALAS.get(_norma(palabra))


def _separar(palabras: list[str]) -> tuple[list[str], list[str]]:
    """Las escalas del principio («mil millones») y lo que sigue, sin el «de» que las une («millones de pasos»)."""
    n = next((i for i, p in enumerate(palabras) if _escala(p) is None), len(palabras))
    resto = palabras[n:]
    if n and resto and _norma(resto[0]) in ("de", "do"):
        resto = resto[1:]
    return palabras[:n], resto


def _misma(a: str, b: str) -> bool:
    a, b = _norma(a), _norma(b)
    if a in _GRUPO or b in _GRUPO:
        return _GRUPO.get(a) == _GRUPO.get(b)
    corta, larga = sorted((a, b), key=len)
    return a == b or (len(corta) >= 4 and larga.startswith(corta))  # «persona» / «personas»


def _segun(antes: str, despues: str, unidad: str) -> tuple[str, bool]:
    """La unidad para UNA aparición del número, y si lo que propuso el modelo estaba bien."""
    if rango := _RANGO.match(despues):
        despues = despues[rango.end():]
    corte = _CORTE.search(despues)
    escala, resto = _separar(_palabras(despues[:corte.start()] if corte else despues))
    escala_dicha, dicho = _separar(_palabras(unidad))

    cerca = []  # lo que el número cuenta: hasta tres palabras, sin cruzar un nexo («5 personas por semana» no son semanas)
    for palabra in resto[:3]:
        if _norma(palabra) in _NEXOS:
            break
        cerca.append(palabra)
    moneda = _palabras(antes[-4:])[-1:] if re.search(r"[$€]\s*$", antes) else []
    vale = bool(dicho) and any(_misma(dicho[0], p) for p in [*cerca, *moneda]) and all(
        any(_misma(d, p) for p in resto) for d in dicho[1:] if _norma(d) not in _NEXOS)
    if vale:
        nombre = " ".join(dicho) if escala_dicha else unidad.strip()
    elif resto and (resto[0] == "%" or (dicho and _norma(resto[0]) in _GRUPO)):
        nombre = resto[0]  # la medida que dice el texto, con su palabra
    else:
        nombre = ""

    misma_escala = [_escala(p) for p in escala] == [_escala(p) for p in escala_dicha]
    partes = [" ".join(escala_dicha if misma_escala else escala), nombre]
    completa = " ".join(p for p in partes if p)
    if len(completa) > UNIDAD_MAX:  # la escala cambia el valor: si no entra todo, queda ella
        completa = partes[0] or nombre
    return (completa if len(completa) <= UNIDAD_MAX else ""), misma_escala and (vale or not dicho)


def unidad_fiel(texto: str, numero: float | int, unidad: str) -> str:
    """La unidad que el texto respalda para ese número. Respeta la del modelo si es la misma medida («min» / «minutos»)."""
    lecturas = [_segun(texto[:i], texto[f:], unidad) for valor, i, f in cifras_con_lugar(texto) if valor == numero]
    return next((u for u, bien in lecturas if bien), lecturas[0][0] if lecturas else "")
