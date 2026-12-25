"""Director del Reel (PO1-c5, c5-8a): UN agente y UNA llamada al LLM con los seis roles del video.

Pedido de Frank (2026-12-15): con «Reel» solo no se corre la línea del carrusel (estratega → redactor → director de
arte → revisor con rondas): un Director escribe las escenas desde la fuente y el Reel sale violento y rápido. Mismo
modelo que el Director creativo del póster (`director_poster.py`).

- El modelo escribe 4 a 6 escenas (portada, 2 a 4 «dato»/«frase», cierre) con textos cortos, «destacar» y, en cada
  dato y frase, una CITA copiada de la fuente. También elige la música si la persona no eligió.
- El código decide lo que no es juicio de lenguaje: los segundos de cada escena (ritmo de lectura), el número de un dato
  (`corregir_dato`), la marca y la atribución. El guion sale validado contra `contracts/video/guion.schema.json`.
- Revisor = código, sin otra llamada: la cita se ubica literal en la fuente (`ubicar_hecho`) y cada cifra del texto
  tiene que estar en ella; en la portada y el cierre, cada cifra tiene que estar en la fuente. Lo que no cuadra NO se
  queda como hallazgo (rojo) para que lo vea una persona. La FORMA se le devuelve al modelo una vez y, si hay escenas
  en rojo, se le pide UNA corrección dirigida (cuesta ~2 s): gana la versión con menos rojos, nunca se esconde uno.
"""

import json
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

import logging

from app.agentes.cliente_llm import ClienteLLM, LLMError
from app.agentes.comun import AgenteError, cargar_prompt, pedir_json
from app.agentes.director_poster import Hallazgo, _cifras, texto_de_fuente
from app.agentes.director_video import ROLES, _AvisoMusica, _AvisoRoles, corregir_dato, linea_publicacion, lista_musica, roles_en
from app.agentes.verificar_hechos import HechoUbicado, ubicar_hecho
from app.fuentes.cargador_fuente import FuenteCargada
from app.video.guion import pistas_de_la_biblioteca, validar_guion

log = logging.getLogger(__name__)

MAX_TOKENS_REEL = 1100  # incluye las citas traducidas
MARCA = "Fidalia"
TIPOS_MEDIO = ("dato", "frase")
# Palabras como máximo por tipo de escena: el Reel se lee de un vistazo (lo mismo que dice el prompt).
MAX_PALABRAS = {"portada": 8, "dato": 12, "frase": 12, "cierre": 6}
MIN_ESCENAS, MAX_ESCENAS = 4, 6
# El campo del lienzo en que viaja cada escena (eventos texto_propuesto / escribir_texto con su número en `slide`).
CAMPO_DE_TIPO = {"portada": "titulo", "dato": "cuerpo", "frase": "cuerpo", "cierre": "cta"}


@dataclass(frozen=True)
class ResultadoReel:
    guion: dict  # válido contra el contrato del guion (con música si la hay)
    citas: dict[int, HechoUbicado]  # escena (1..n) → su cita ubicada en la fuente
    hallazgos: tuple[Hallazgo, ...]  # campo = "escena N"; vacío = verde
    roles: tuple[tuple[str, str], ...]
    modelo: str
    fallback: bool
    traducciones: dict[int, str] = field(default_factory=dict)  # escena → su cita en el idioma de salida, para mostrar


def segundos_para_leer(texto: str, base: float = 1.0, minimo: float = 1.5) -> float:
    """Ritmo de Reel (el mismo que `segundosParaLeer` del frontend): ~4 palabras por segundo, entre `minimo` y 4."""
    palabras = len(texto.split())
    return round(min(4.0, max(minimo, base + palabras * 0.22)) * 2) / 2


def _segundos(tipo: str, texto: str) -> float:
    if tipo == "portada":
        return segundos_para_leer(texto, 1.2)
    if tipo == "dato":
        return segundos_para_leer(texto, 1.4, 2.5)  # el número cuenta ~1 s y después entra el texto
    if tipo == "cierre":
        return 2.5  # la marca y el pie terminan de entrar
    return segundos_para_leer(texto)


def construir_mensajes(
    fuente: FuenteCargada, idioma: str, estilo: str, pista: str | None, publicacion: str | None = None,
) -> list[dict[str, str]]:
    """Prompt fijo primero (system) y lo variable al final (user), por el caché de Groq."""
    musica = f"Música ya elegida por la persona: {pista} (no la cambies)" if pista else f"Música disponible:\n{lista_musica()}"
    usuario = (
        f"Idioma: {idioma}\n"
        f"Estilo del video: {estilo}\n"
        f"{linea_publicacion(publicacion)}\n"
        f"{musica}\n\n"
        f"Fuente:\n<<<\n{texto_de_fuente(fuente)}\n>>>"
    )
    return [
        {"role": "system", "content": cargar_prompt("director_reel")},
        {"role": "user", "content": usuario},
    ]


def _texto(e: dict, clave: str = "texto") -> str:
    valor = e.get(clave)
    return valor.strip() if isinstance(valor, str) else ""


def armar_guion(dato: dict, *, estilo: str, atribucion: str, pista: str | None) -> dict:
    """El guion del contrato a partir de la respuesta: segundos y número por código, sin las citas."""
    escenas = []
    for e in dato["escenas"]:
        tipo, texto = e.get("tipo"), _texto(e)
        escena: dict[str, Any] = {"tipo": tipo, "texto": texto, "segundos": _segundos(tipo, texto)}
        destacar = _texto(e, "destacar")
        if tipo != "cierre" and destacar and destacar in texto:  # tiene que ser literal del texto: si no, se quita
            escena["destacar"] = destacar
        if tipo == "dato":
            numero = e.get("numero")
            escena["numero"] = numero if isinstance(numero, (int, float)) and not isinstance(numero, bool) else None
            escena["unidad"] = str(e.get("unidad") or "")[:12]
            escena = corregir_dato(escena)
            if escena["tipo"] == "dato" and not isinstance(escena.get("numero"), (int, float)):
                # Varias cifras y ninguna única para contar («1 a 4 semanas», «5-10%»): frase, nunca un run caído.
                escena = {k: v for k, v in escena.items() if k not in ("numero", "unidad")} | {"tipo": "frase"}
            if escena["tipo"] == "frase":  # sin cifra que contar: frase, con su ritmo
                escena["segundos"] = _segundos("frase", texto)
        escenas.append(escena)
    elegida = pista or (dato.get("musica") if dato.get("musica") in pistas_de_la_biblioteca() else None)
    guion: dict[str, Any] = {"estilo": estilo, "formato": "reel_9x16", "marca": MARCA, "atribucion": atribucion,
                             "escenas": escenas}
    if elegida:
        guion["musica"] = {"pista": elegida}
    return guion


def validar_guion_armado(dato: Any, *, estilo: str, atribucion: str, pista: str | None) -> list[str]:
    """Lo mínimo para hacer el video (el último intento): la forma básica y un guion válido contra el contrato. Lo que
    falte para la fidelidad (una cita) no rechaza: queda en rojo para una persona, en vez de que el run se caiga."""
    if not isinstance(dato, dict) or not isinstance(dato.get("escenas"), list):
        return ["la respuesta debe ser un objeto con la lista 'escenas'"]
    escenas = dato["escenas"]
    if not MIN_ESCENAS <= len(escenas) <= MAX_ESCENAS:
        return [f"deben ser entre {MIN_ESCENAS} y {MAX_ESCENAS} escenas (llegaron {len(escenas)})"]
    motivos = [f"escena {i}: 'tipo' debe ser uno de {list(MAX_PALABRAS)} y 'texto' no puede estar vacío"
               for i, e in enumerate(escenas, start=1)
               if not isinstance(e, dict) or e.get("tipo") not in MAX_PALABRAS or not _texto(e)]
    return motivos or validar_guion(armar_guion(dato, estilo=estilo, atribucion=atribucion, pista=pista))


def validar_estructura(dato: Any, *, estilo: str, atribucion: str, pista: str | None) -> list[str]:
    """Motivos de forma del primer intento (se le devuelven al modelo una vez): además de lo mínimo, el largo de cada
    escena, sin escenas repetidas y la cita de cada dato y frase. Vacío = cumple."""
    basicos = validar_guion_armado(dato, estilo=estilo, atribucion=atribucion, pista=pista)
    if basicos:
        return basicos
    motivos: list[str] = []
    vistos: set[str] = set()
    for i, e in enumerate(dato["escenas"], start=1):
        texto = _texto(e)
        if texto.lower() in vistos:
            motivos.append(f"escena {i}: repite el texto de otra escena; cada escena dice una idea distinta")
        vistos.add(texto.lower())
        if len(texto.split()) > MAX_PALABRAS[e["tipo"]]:
            motivos.append(f"escena {i}: {len(texto.split())} palabras, el máximo de un {e['tipo']} es {MAX_PALABRAS[e['tipo']]}")
        if e["tipo"] in TIPOS_MEDIO and not _texto(e, "cita"):
            motivos.append(f"escena {i}: un {e['tipo']} trae la 'cita' copiada de la fuente")
    return motivos


def revisar(dato: dict, fuente: FuenteCargada) -> tuple[dict[int, HechoUbicado], list[Hallazgo]]:
    """Revisor por código (sin LLM): cita literal y cifras del texto dentro de ella; portada y cierre, contra la fuente."""
    citas: dict[int, HechoUbicado] = {}
    hallazgos: list[Hallazgo] = []
    cifras_fuente = _cifras(fuente.texto)
    for i, e in enumerate(dato["escenas"], start=1):
        campo, texto = f"escena {i}", _texto(e)
        if e["tipo"] not in TIPOS_MEDIO:
            faltan = sorted(_cifras(texto) - cifras_fuente)
            if faltan:
                hallazgos.append(Hallazgo(campo, f"la cifra {', '.join(faltan)} no está en la fuente", "cifra_sin_fuente"))
            continue
        cita = _texto(e, "cita")
        ubicada = ubicar_hecho(cita, fuente.fragmentos) if cita else None  # sin cita no hay nada que ubicar
        if ubicada is None:
            hallazgos.append(Hallazgo(campo, "la cita no aparece literal en la fuente", "cita_no_literal"))
            continue
        citas[i] = ubicada
        faltan = sorted(_cifras(texto) - _cifras(ubicada.texto))
        if faltan:
            hallazgos.append(Hallazgo(campo, f"la cifra {', '.join(faltan)} no está en la cita"))
    return citas, hallazgos


def traducciones_de(dato: dict, citas: dict[int, HechoUbicado]) -> dict[int, str]:
    """Las citas en el idioma de salida (solo para mostrar). Una traducción que cambia las cifras se descarta."""
    salida: dict[int, str] = {}
    for i, cita in citas.items():
        texto = " ".join(_texto(dato["escenas"][i - 1], "cita_traducida").split())
        if texto and texto.lower() != " ".join(cita.texto.split()).lower() and _cifras(texto) == _cifras(cita.texto):
            salida[i] = texto
    return salida


async def dirigir_reel(
    cliente: ClienteLLM,
    fuente: FuenteCargada,
    *,
    idioma: str = "es",
    estilo: str = "tipografia_cinetica",
    pista: str | None = None,
    atribucion: str = "",
    publicacion: str | None = None,
    al_rol: Callable[[str, str], None] | None = None,
    al_musica: Callable[[str], None] | None = None,
) -> ResultadoReel:
    """Pide las escenas (1 llamada; un reintento si la forma no cumple y una corrección si hay rojos), arma el guion y
    lo revisa por código.

    `al_rol(rol, nota)` y `al_musica(pista)` (opcionales) se llaman en vivo desde el streaming.
    Lanza AgenteError (forma inválida tras el reintento) o LLMError (cliente). Una cita o una cifra que no cuadra NO
    lanza: vuelve en `hallazgos` para que una persona decida.
    """
    mensajes = construir_mensajes(fuente, idioma, estilo, pista, publicacion)
    validar = lambda d: validar_estructura(d, estilo=estilo, atribucion=atribucion, pista=pista)  # noqa: E731
    tolerante = lambda d: validar_guion_armado(d, estilo=estilo, atribucion=atribucion, pista=pista)  # noqa: E731
    avisos = [a for a in (_AvisoRoles(al_rol, ROLES) if al_rol else None,
                          _AvisoMusica(al_musica) if al_musica and not pista else None) if a]
    dato, resp = await pedir_json(
        cliente,
        "estratega",
        mensajes,
        validar,
        validar_ultimo=tolerante,
        max_tokens=MAX_TOKENS_REEL,
        permitir_fallback=True,
        reintentos=1,
        al_fragmento=(lambda texto: [a(texto) for a in avisos]) if avisos else None,
    )
    citas, hallazgos = revisar(dato, fuente)
    if hallazgos:  # una corrección dirigida; si falla o no mejora, queda la primera versión con sus rojos
        pedido = (
            "Estas escenas no cuadran con la fuente:\n- " + "\n- ".join(f"{h.campo}: {h.motivo}" for h in hallazgos)
            + "\nCorrígelas: copia cada cita letra por letra de la fuente; si una cifra no está escrita con dígitos "
            "en la fuente, no la escribas con dígitos. Devuelve de nuevo SOLO el JSON completo."
        )
        try:
            dato2, resp2 = await pedir_json(
                cliente, "estratega",
                mensajes + [{"role": "assistant", "content": json.dumps(dato, ensure_ascii=False)},
                            {"role": "user", "content": pedido}],
                tolerante, max_tokens=MAX_TOKENS_REEL, permitir_fallback=True, reintentos=0,
            )
            citas2, hallazgos2 = revisar(dato2, fuente)
            if len(hallazgos2) < len(hallazgos):
                dato, resp, citas, hallazgos = dato2, resp2, citas2, hallazgos2
        except (AgenteError, LLMError) as exc:
            log.info("La corrección del Director del Reel no sirvió: %s", exc)
    guion = armar_guion(dato, estilo=estilo, atribucion=atribucion, pista=pista)
    roles = tuple(roles_en(json.dumps({"roles": dato.get("roles")}, ensure_ascii=False), ROLES))
    return ResultadoReel(guion, citas, tuple(hallazgos), roles, resp.modelo, resp.fallback,
                          traducciones_de(dato, citas))
