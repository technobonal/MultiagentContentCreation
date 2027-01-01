"""Guion de video (RM1): validación por contrato y reglas cruzadas.

Las reglas son las MISMAS que `reglas_guion` de contracts/validate.py y que frontend/src/video/reglasGuion.ts; una
prueba recorre contracts/video/examples con esta implementación para que no se separen.
"""

import json
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

from app.events.validador import obtener_validador_guion

# Cuadros que se solapan en cada transición (video/src/guion.ts) y cuadros por segundo.
CUADROS_TRANSICION = 14
FPS = 30
MAX_SEGUNDOS = 60

# Duración del Reel por tipo de pieza, en segundos (pedido de Frank, 2026-12-15; práctica de Reels: 7-15 s para un
# golpe, 15-30 s para algo educativo). Un póster es un solo mensaje: corto y repetible; un carrusel tiene 6 ideas.
DURACION_POR_PIEZA: dict[str, tuple[float, float]] = {"reel": (10, 15), "carrusel": (15, 25), "poster": (7, 12)}
SEGUNDOS_ESCENA_MAX = 4.0  # estirar más una escena se siente lento


def ajustar_duracion(escenas: list[dict], minimo: float, maximo: float) -> list[dict]:
    """Lleva la suma de segundos al rango: si sobra, quita escenas del medio desde la última (portada y cierre
    quedan siempre); si falta, estira las escenas por igual, cada una hasta SEGUNDOS_ESCENA_MAX. Devuelve copias."""
    escenas = [dict(e) for e in escenas]
    while sum(e["segundos"] for e in escenas) > maximo and len(escenas) > 2:
        del escenas[-2]  # la última del medio (la anteúltima de la lista; el cierre es la última)
    falta = minimo - sum(e["segundos"] for e in escenas)
    while falta > 1e-9:
        estirables = [e for e in escenas if e["segundos"] < SEGUNDOS_ESCENA_MAX]
        if not estirables:
            break
        # De a medio segundo, por turno, empezando por la primera: queda en múltiplos de 0,5 y nunca bajo el mínimo.
        for e in estirables:
            if falta <= 1e-9:
                break
            e["segundos"] = min(SEGUNDOS_ESCENA_MAX, e["segundos"] + 0.5)
            falta -= 0.5
    return escenas


# Cifras de un texto, en orden: 1) «12 500»: con espacio no se sabe si es un número o dos, así que no se usa; 2) miles
# con punto o coma, con o sin decimales; 3) número común. Fechas y versiones («12.05.2024») no son cifras.
_CIFRA = re.compile(
    r"(?<!\d)(?<!\d[.,])(?:(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)(?:[.,]\d+)*)"
    r"|([1-9]\d{0,2}([.,])\d{3}(?:\3\d{3})*)((?!\3)[.,]\d+)?|(\d+)([.,]\d+)?)(?![.,]?\d)", re.ASCII
)


def cifras(texto: str) -> list[float | int]:
    """Valores de las cifras escritas: «12.500» -> 12500; «4,5» -> 4.5. La misma lectura que `cifras` de
    video/src/comun/texto.ts y contracts/validate.py."""
    return [valor for valor, _, _ in cifras_con_lugar(texto)]


def cifras_con_lugar(texto: str) -> list[tuple[float | int, int, int]]:
    """Cada cifra con su lugar en el texto: (valor, inicio, fin)."""
    salida: list[tuple[float | int, int, int]] = []
    for m in _CIFRA.finditer(texto):
        ambigua, con_miles, separador, resto_miles, entero, resto = m.groups(default="")
        if ambigua:
            continue
        valor = float(f"{con_miles.replace(separador, '') if con_miles else entero}.{(resto_miles or resto)[1:] or 0}")
        salida.append((int(valor) if valor.is_integer() else valor, *m.span()))
    return salida


@lru_cache(maxsize=1)
def fichas_musica() -> tuple[dict, ...]:
    """Fichas de video/public/sonido/musica.json (la biblioteca CC0 / CC BY), en su orden."""
    ruta = Path(__file__).resolve().parents[3] / "video" / "public" / "sonido" / "musica.json"
    return tuple(json.loads(ruta.read_text(encoding="utf-8"))) if ruta.is_file() else ()


def pistas_de_la_biblioteca() -> frozenset[str]:
    """S3: ids de la biblioteca de sonido."""
    return frozenset(p["id"] for p in fichas_musica())


def reglas_guion(guion: dict) -> list[str]:
    """Reglas que el esquema no expresa: orden portada/cierre, «destacar» literal, número escrito, duración."""
    errores = []
    escenas = guion["escenas"]
    tipos = [e["tipo"] for e in escenas]
    if tipos[0] != "portada" or tipos.count("portada") != 1:
        errores.append("la primera escena debe ser la única portada")
    if tipos[-1] != "cierre" or tipos.count("cierre") != 1:
        errores.append("la última escena debe ser el único cierre")
    for i, e in enumerate(escenas):
        destacar = e.get("destacar")
        if destacar is not None and destacar not in e["texto"]:
            errores.append(f"escena {i + 1}: 'destacar' no es subcadena literal del texto")
        if e["tipo"] == "dato" and e["numero"] not in cifras(e["texto"]):
            errores.append(f"escena {i + 1}: el número {e['numero']} no aparece en el texto")
    segundos = sum(e["segundos"] for e in escenas) - CUADROS_TRANSICION * (len(escenas) - 1) / FPS
    if segundos > MAX_SEGUNDOS:
        errores.append(f"el video dura {segundos:.1f} s y el máximo es {MAX_SEGUNDOS} s")
    pista = (guion.get("musica") or {}).get("pista")
    if pista is not None and pista not in pistas_de_la_biblioteca():
        errores.append(f"la pista «{pista}» no está en la biblioteca de sonido")
    return errores


def errores_de_letra(letra: dict) -> list[str]:
    """Las claves de letra (`efecto`, `efecto_en`) sueltas, contra sus reglas en el contrato del guion."""
    validador = obtener_validador_guion()
    reglas = validador.schema["properties"]
    return [f"{k}: {e.message}" for k, v in letra.items() for e in validador.evolve(schema=reglas[k]).iter_errors(v)]


def validar_guion(guion: Any) -> list[str]:
    """Contrato (forma) y, si la forma está bien, las reglas cruzadas. Lista vacía = válido."""
    errores = [
        f"{'/'.join(str(p) for p in e.absolute_path) or '/'}: {e.message}"
        for e in obtener_validador_guion().iter_errors(guion)
    ]
    return errores[:6] if errores else reglas_guion(guion)
