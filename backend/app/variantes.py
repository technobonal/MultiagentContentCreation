"""Variantes de una plantilla (campos opcionales `variantes` y `composiciones` de la ficha), sin LLM.

Las dos salen del `run_id`, cada una por su lado: el mismo run siempre da lo mismo.
- Variante: cambio de colores "original -> nuevo" para los fondos de los slides (backend) y el SVG (lienzo).
- Composición: otras siluetas y adornos; el SVG trae las dos y el lienzo deja la elegida.
- Efecto de texto: cómo se dibujan las letras grandes (portada y dato gigante).
Las tres viajan en `plantilla_elegida`.
"""

import copy
import hashlib
from dataclasses import dataclass


@dataclass(frozen=True)
class Variante:
    id: str
    nombre: str
    reemplazos: dict[str, str]
    forzada: bool = False


@dataclass(frozen=True)
class Composicion:
    id: str
    nombre: str
    forzada: bool = False


@dataclass(frozen=True)
class Efecto:
    id: str
    nombre: str
    forzada: bool = False


SIN_EFECTO = "ninguno"


def _elegir(disponibles: list[dict], semilla: str, forzada: str, que: str) -> dict:
    """La `forzada` (para probar una; debe existir) o la que toque según la semilla."""
    if forzada:
        elegida = next((d for d in disponibles if d["id"] == forzada), None)
        if elegida is None:
            ids = ", ".join(d["id"] for d in disponibles)
            raise ValueError(f"La plantilla no tiene la {que} «{forzada}». Disponibles: {ids}.")
        return elegida
    # `hash()` cambia entre procesos; sha256 no.
    numero = int.from_bytes(hashlib.sha256(semilla.encode("utf-8")).digest()[:8], "big")
    return disponibles[numero % len(disponibles)]


def pedida(ficha: dict, clave: str, del_run: str | None, global_: str = "") -> str:
    """La paleta o forma que pidió la persona (`diseno.variante` / `diseno.composicion`), si la plantilla la tiene;
    si no, la global de config (para pruebas) o "" (se sortea). Un pedido que esta plantilla no tiene (por ejemplo
    con plantilla automática) no tumba el run: se sortea."""
    if del_run and any(d.get("id") == del_run for d in ficha.get(clave) or []):
        return del_run
    return global_


def elegir_composicion(ficha: dict, run_id: str, forzada: str = "") -> Composicion | None:
    """None si la plantilla no declara composiciones."""
    disponibles = ficha.get("composiciones") or []
    if not disponibles:
        return None
    # La semilla lleva un sufijo para que la composición no vaya atada a la paleta.
    elegida = _elegir(disponibles, f"{run_id}:composicion", forzada, "composición")
    return Composicion(elegida["id"], elegida["nombre"], bool(forzada))


def elegir_variante(ficha: dict, run_id: str, forzada: str = "") -> Variante | None:
    """None si la plantilla no declara variantes. `forzada` (la que pidió la persona) debe existir en la ficha.

    Sin pedido («Automática»), la ORIGINAL del diseño: la primera de la lista, pensada para él (decisión de Frank,
    2026-12-24; antes se sorteaba y salían colores fuera de la marca, como Atardecer u Oro noir). `run_id` queda en la
    firma por compatibilidad: la composición y el efecto sí se siguen sorteando con él.
    """
    disponibles = ficha.get("variantes") or []
    if not disponibles:
        return None
    elegida = _elegir(disponibles, run_id, forzada, "variante") if forzada else disponibles[0]
    return Variante(elegida["id"], elegida["nombre"], dict(elegida["reemplazos"]), bool(forzada))


def elegir_efecto(ficha: dict, run_id: str, del_run: str | None = None, global_: str = "") -> Efecto | None:
    """El efecto que pidió la persona, el global de config o el que toque por sorteo. None: sin efecto (porque se
    pidió «ninguno» o porque la plantilla no declara efectos)."""
    disponibles = ficha.get("efectos") or []
    forzada = del_run if del_run == SIN_EFECTO else pedida(ficha, "efectos", del_run, global_)
    if not disponibles or forzada == SIN_EFECTO:
        return None
    elegido = _elegir(disponibles, f"{run_id}:efecto", forzada, "efecto de texto")
    return Efecto(elegido["id"], elegido["nombre"], bool(forzada))


def ficha_con_variante(ficha: dict, variante: Variante | None) -> dict:
    """Copia de la ficha con los fondos de los slides en los colores de la variante (la original no se modifica)."""
    if variante is None or not variante.reemplazos:
        return ficha
    cambios = {de.upper(): a for de, a in variante.reemplazos.items()}
    slides = [
        {**s, "fondo": cambios.get(s["fondo"].upper(), s["fondo"])} if "fondo" in s else s
        for s in ficha["slides"]
    ]
    return {**ficha, "slides": slides}


def con_mascota(payload: dict, diseno: dict | None) -> dict:
    """`plantilla_elegida` con `mascota: false` si la persona pidió el carrusel sin Kira (ausente = con Kira)."""
    return {**payload, "mascota": False} if (diseno or {}).get("mascota") is False else payload


def con_tamano_letra(payload: dict, diseno: dict | None) -> dict:
    """`plantilla_elegida` con el tamaño de letra pedido (ausente = mediana, la de la plantilla). Lo dibuja el lienzo."""
    tamano = (diseno or {}).get("tamano_letra")
    return {**payload, "tamano_letra": tamano} if tamano in ("pequena", "grande") else payload


# TL2 · En «grande» el texto se escribe para la letra: un título corto se ve gigante, uno largo obliga a achicarla.
# (portada, los demás). Inflado, Peluche y Gelatina usan una letra redonda, mucho más ancha: entran menos caracteres.
_TITULO_GRANDE = (36, 42)
_TITULO_GRANDE_ANCHA = (30, 36)
_EFECTOS_ANCHOS = frozenset({"inflado", "peluche", "gelatina"})
_TEXTO_GRANDE = {"subtitulo": 70, "cuerpo": 150, "cta": 70}
_SLIDE_FUENTES = 6


def ficha_con_tamano(ficha: dict, tamano: str | None, efecto: str | None = None) -> dict:
    """Copia de la ficha con límites de texto más cortos si la persona pidió letra grande; si no, la misma ficha.

    Se aplica antes que los moldes y las disposiciones, y también a los límites que cada disposición trae. Solo baja:
    un límite que ya era más corto (el de una foto alta) queda como está."""
    if tamano != "grande":
        return ficha
    portada, interior = _TITULO_GRANDE_ANCHA if efecto in _EFECTOS_ANCHOS else _TITULO_GRANDE

    def limitar(numero: int, dato: dict, nombre: str) -> None:
        maximo = (portada if numero == 1 else interior) if nombre == "titulo" else _TEXTO_GRANDE.get(nombre)
        if maximo is not None and dato.get("longitud_max"):
            dato["longitud_max"] = min(dato["longitud_max"], maximo)

    nueva = copy.deepcopy(ficha)
    for slide in nueva["slides"]:
        if slide["numero"] == _SLIDE_FUENTES:
            continue
        for campo in slide.get("campos", []):
            limitar(slide["numero"], campo, campo["nombre"].strip("{}"))
            for disposicion in campo.get("disposiciones", []):
                for elemento in disposicion["elementos"]:
                    limitar(slide["numero"], elemento, elemento["campo"].strip("{}"))
    return nueva


def payload_con_variante(
    payload: dict, variante: Variante | None, composicion: Composicion | None = None, efecto: Efecto | None = None
) -> dict:
    """Payload de `plantilla_elegida` con la variante, la composición y el efecto, y su porqué en el motivo."""
    resultado = dict(payload)
    for etiqueta, elegida in (("Colores", variante), ("Composición", composicion), ("Efecto de texto", efecto)):
        if elegida is not None:
            porque = ("fijada para probarla" if elegida.forzada
                      else "la original del diseño" if etiqueta == "Colores" else "según el identificador del run")
            resultado["motivo"] = f"{resultado['motivo']}. {etiqueta}: {elegida.nombre} ({porque})"
    if variante is not None:
        resultado["variante"] = {"id": variante.id, "reemplazos": variante.reemplazos}
    if composicion is not None:
        resultado["composicion"] = composicion.id
    if efecto is not None:
        resultado["efecto"] = efecto.id
    return resultado
