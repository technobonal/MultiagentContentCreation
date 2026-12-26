"""Director creativo de video (RM1-d): UNA llamada al LLM que planifica el guion con seis roles.

Pedido de Frank (2026-12-11): un solo agente para video (y después pósters) en vez de varios, para ahorrar cupo.
El prompt fijo (`prompts/director_video.md`) reúne los roles: estratega de retención, guionista, motion designer,
editor de ritmo, especialista de plataforma y accesibilidad.

Fidelidad por construcción: el modelo NUNCA escribe texto. Recibe los textos aprobados del carrusel con un id (T1, T2…)
y CTA fijos del catálogo (C1, C2…), y responde con ids. El código copia el texto exacto de cada id, comprueba que
«destacar» y el número estén dentro de ese texto y valida el guion contra el contrato (contracts/video/guion.schema.json)
con las mismas reglas cruzadas que validate.py y el frontend. Si algo no cumple, se le devuelven los motivos al modelo
una vez (`pedir_json`); si sigue sin cumplir, falla con AgenteError y la app usa el guion automático (sin LLM).

F2: también elige las fotos del carrusel por id (F1, F2…, con su slide y su texto alternativo); el código pone la ruta
real de la foto y valida que exista, que no se repita y que no vaya en el cierre.
DM1: elige también la música de la biblioteca por su id (`"musica"`, al final); el código valida que exista.

Usa el rol «estratega» del cliente: es el planificador y comparte su cadena de modelos (sin tocar el cliente).
"""

import json
import re
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.agentes.cliente_llm import ClienteLLM
from app.agentes.comun import cargar_prompt, pedir_json
from app.video.guion import (
    DURACION_POR_PIEZA, ajustar_duracion, cifras, fichas_musica, pistas_de_la_biblioteca, validar_guion,
)
from app.video.unidades import unidad_fiel

ESTILOS = ("tipografia_cinetica", "poster_plano", "efectos_texto", "shonen", "acido", "subtitulos", "cristal", "zine", "cromo", "garabato")
TIPOS = ("portada", "frase", "dato", "cierre")
MAX_TOKENS_DIRECTOR = 700  # salida real medida ~350; Groq descuenta el tope entero del OTPM de qwen (1000/min)
# Roles del prompt, en el orden en que el modelo los anota (el frontend enciende un chip por rol).
ROLES = ("retencion", "guion", "motion", "ritmo", "plataforma", "accesibilidad")
NOTA_MAX = 160
# Un bloque de rol ya COMPLETO dentro del JSON que va llegando: {"rol": "x", "nota": "..."}.
_BLOQUE_ROL = re.compile(r'\{\s*"rol"\s*:\s*"([a-z]+)"\s*,\s*"nota"\s*:\s*"((?:[^"\\]|\\.)*)"\s*\}')
TEXTO_MAX = 220  # contracts/video/guion.schema.json: $defs/texto
CIERRE_MAX = 80  # contracts/video/guion.schema.json: $defs/cierre

# DM1: la música elegida, ya COMPLETA dentro del JSON que va llegando (la señal para mostrarla en vivo).
_MUSICA = re.compile(r'"musica"\s*:\s*"([a-z0-9-]{1,40})"')

# CTA fijos por idioma: invitan a una acción y no afirman nada del tema (no necesitan verificación).
CATALOGO_CTA: dict[str, tuple[str, ...]] = {
    "es": ("Guárdalo para después", "Compártelo con quien lo necesite", "Síguenos para más contenido"),
    "pt-BR": ("Salve para depois", "Compartilhe com quem precisa", "Siga para mais conteúdo"),
}

# UX3: los cierres de antes del español neutro. No se ofrecen más, pero un guion ya guardado los sigue pudiendo usar.
CTA_ANTERIORES = ("Guardalo para después", "Compartilo con quien lo necesite", "Seguinos para más contenido")

# Orden de los campos dentro de un slide (el título antes que el cuerpo).
_ORDEN_CAMPO = {"titulo": 0, "subtitulo": 1, "cuerpo": 2, "cta": 3}


@dataclass(frozen=True)
class Candidato:
    """Un texto que el Director puede elegir: id, de dónde sale y el texto exacto."""

    id: str
    texto: str
    slide: int | None = None
    campo: str = ""

    @property
    def es_cta(self) -> bool:
        return self.id.startswith("C") or self.campo == "cta"


@dataclass(frozen=True)
class FotoCandidata:
    """F2 · Una foto del carrusel que el Director puede elegir: id, slide, descripción y la ruta real del run."""

    id: str
    slide: int
    alt: str
    src: str


def fotos_candidatas(imagenes: Mapping[int, tuple[str, str]], src_de: Callable[[str], str]) -> list[FotoCandidata]:
    """Fotos colocadas en el carrusel (slide → (referencia, alt)) en orden de slide, sin repetir, como F1, F2…"""
    fotos: list[FotoCandidata] = []
    vistas: set[str] = set()
    for slide in sorted(imagenes):
        ref, alt = imagenes[slide]
        if ref in vistas:
            continue
        vistas.add(ref)
        fotos.append(FotoCandidata(f"F{len(fotos) + 1}", slide, alt, src_de(ref)))
    return fotos


@dataclass(frozen=True)
class ResultadoDirector:
    guion: dict
    roles: tuple[tuple[str, str], ...]  # (rol, nota) en el orden de ROLES; los que el modelo no anotó, no están
    modelo: str
    fallback: bool


def candidatos(textos: Mapping[tuple[int, str], str], idioma: str) -> list[Candidato]:
    """Textos aprobados (T…) en orden de slide y campo, más los CTA del catálogo (C…). Los vacíos o largos no entran."""
    aprobados = sorted(
        ((s, c, t.strip()) for (s, c), t in textos.items() if t and t.strip() and len(t.strip()) <= TEXTO_MAX),
        key=lambda x: (x[0], _ORDEN_CAMPO.get(x[1], 9)),
    )
    lista = [Candidato(f"T{i}", t, s, c) for i, (s, c, t) in enumerate(aprobados, start=1)]
    lista += [Candidato(f"C{i}", t) for i, t in enumerate(CATALOGO_CTA.get(idioma, CATALOGO_CTA["es"]), start=1)]
    return lista


# R3 · Enfoque del Reel según el tipo de publicación (contracts/common.schema.json, publicacion_id). Viaja en el mensaje
# del usuario (el prompt fijo no cambia, por el caché) y solo orienta el tono: la fidelidad a la fuente manda.
ENFOQUES = {
    "tutorial": "tutorial: di qué va a aprender quien lo ve y avanza en orden, un paso o una acción por escena",
    "tips": "tips y datos: un consejo o una cifra útil por escena, directo y fácil de recordar",
    "promocion": "promoción: el beneficio principal primero y un cierre que invite a actuar, sin exagerar ni apurar",
    "marca": "marca: tono inspirador y cercano, centrado en los valores y el propósito",
    "noticia": "noticia: la novedad en la portada y después qué cambia, con tono informativo",
    "educativo": "educativo: explica el tema de lo simple a lo complejo, con palabras claras para estudiar",
    "infantil": "infantil: para chicos, con palabras simples, frases muy cortas y tono alegre",
}


def linea_publicacion(publicacion: str | None) -> str:
    """La línea del pedido con el enfoque («» si no se eligió tipo)."""
    enfoque = ENFOQUES.get(publicacion or "")
    return f"Tipo de publicación: {enfoque}. No agregues nada que la fuente no diga.\n" if enfoque else ""


def construir_mensajes(
    lista: list[Candidato], estilo_pedido: str | None, fotos: Sequence[FotoCandidata] = (), pieza: str = "carrusel",
    publicacion: str | None = None,
) -> list[dict[str, str]]:
    """Prompt fijo primero (system) y lo variable al final (user), por el caché de Groq."""
    aprobados = "\n".join(f"{c.id} (slide {c.slide}, {c.campo}): {c.texto}" for c in lista if c.id.startswith("T"))
    catalogo = "\n".join(f"{c.id}: {c.texto}" for c in lista if c.id.startswith("C"))
    lista_fotos = "\n".join(f"{f.id} (slide {f.slide}): {f.alt}" for f in fotos) or "ninguna"
    minimo, maximo = DURACION_POR_PIEZA.get(pieza, DURACION_POR_PIEZA["carrusel"])
    usuario = (
        # La biblioteca no cambia entre pedidos: va primero, así el prefijo del mensaje también entra en el caché.
        f"Música disponible:\n{lista_musica()}\n\n"
        f"Textos aprobados:\n{aprobados}\n\n"
        f"CTA del catálogo:\n{catalogo}\n\n"
        f"Fotos del carrusel:\n{lista_fotos}\n\n"
        f"{linea_publicacion(publicacion)}"
        f"Estilos disponibles: {', '.join(ESTILOS)}\n"
        f"Estilo pedido: {estilo_pedido or 'ninguno (elige tú)'}\n"
        f"Duración del video: entre {minimo:g} y {maximo:g} segundos"
    )
    return [
        {"role": "system", "content": cargar_prompt("director_video")},
        {"role": "user", "content": usuario},
    ]


def lista_musica() -> str:
    """DM1 · Una línea por pista: id (ánimo, BPM): título."""
    return "\n".join(f"{p['id']} ({p['animo']}, {round(p['bpm'])} BPM): {p['titulo']}" for p in fichas_musica()) or "ninguna"


def musica_en(texto: str) -> str | None:
    """DM1 · La pista que el modelo ya eligió en el JSON parcial, si es de la biblioteca."""
    m = _MUSICA.search(texto)
    return m[1] if m and m[1] in pistas_de_la_biblioteca() else None


class _AvisoMusica:
    """Avisa la pista elegida apenas aparece completa (y de nuevo solo si un reintento la cambia)."""

    def __init__(self, al_musica: Callable[[str], None]):
        self.al_musica, self.avisada = al_musica, None

    def __call__(self, texto: str) -> None:
        pista = musica_en(texto)
        if pista is not None and pista != self.avisada:
            self.avisada = pista
            self.al_musica(pista)


def roles_en(texto: str, roles: tuple[str, ...] = ROLES) -> list[tuple[str, str]]:
    """Bloques de rol completos dentro de un JSON (a medias o entero), sin repetir rol y solo roles conocidos.
    `roles` cambia en el póster (d4), que tiene sus propias especialidades."""
    vistos: dict[str, str] = {}
    for m in _BLOQUE_ROL.finditer(texto):
        rol = m.group(1)
        if rol in roles and rol not in vistos:
            try:
                nota = json.loads(f'"{m.group(2)}"')
            except json.JSONDecodeError:
                continue
            vistos[rol] = nota.strip()[:NOTA_MAX]
    return [(r, vistos[r]) for r in roles if r in vistos]


class _AvisoRoles:
    """Recibe el texto acumulado del streaming y avisa cada rol nuevo UNA sola vez (aunque haya reintento)."""

    def __init__(self, al_rol: Callable[[str, str], None], roles: tuple[str, ...] = ROLES):
        self.al_rol, self.roles, self.avisados = al_rol, roles, set()

    def __call__(self, texto: str) -> None:
        for rol, nota in roles_en(texto, self.roles):
            if rol not in self.avisados:
                self.avisados.add(rol)
                self.al_rol(rol, nota)


def corregir_dato(escena: dict) -> dict:
    """El número y la unidad de un «dato» los decide el código desde el texto, no el modelo (ver `unidad_fiel`)."""
    escena = _corregir_numero(escena)
    if escena["tipo"] == "dato" and escena.get("numero") in cifras(escena["texto"]):
        escena = {**escena, "unidad": unidad_fiel(escena["texto"], escena["numero"], escena.get("unidad") or "")}
    return escena


def _corregir_numero(escena: dict) -> dict:
    """El número de un «dato» sale del texto (fidelidad por construcción).

    - Si el número del modelo está escrito en el texto, se respeta.
    - Si no, se toma la única cifra de «destacar» o, si no hay, la única cifra del texto.
    - Si el texto no tiene ninguna cifra, la escena pasa a «frase» (sin número que contar).
    - Si hay varias cifras y ninguna coincide, se deja como está: la validación lo rechaza y el modelo corrige.
    """
    numero, texto = escena.get("numero"), escena["texto"]
    if isinstance(numero, (int, float)) and numero in cifras(texto):
        return escena
    cifras_texto = cifras(texto)
    if not cifras_texto:
        frase = {"tipo": "frase", "texto": texto, "segundos": escena["segundos"]}
        if escena.get("destacar"):
            frase["destacar"] = escena["destacar"]
        return frase
    candidatas = cifras(escena.get("destacar") or "") or cifras_texto
    if len(set(candidatas)) == 1:
        return {**escena, "numero": candidatas[0]}
    return escena


def _numero(valor: Any) -> float | int | None:
    if isinstance(valor, bool) or not isinstance(valor, (int, float)):
        return None
    return int(valor) if float(valor).is_integer() else float(valor)


def _escena(e: dict, candidato: Candidato, fotos: Mapping[str, FotoCandidata] | None = None) -> dict:
    """Una escena con el texto literal del candidato (el modelo solo dio su id) y el número decidido por código.
    F2: si eligió una foto conocida (y no es el cierre), lleva la ruta real del run y su texto alternativo."""
    tipo = e["tipo"]
    segundos = _numero(e.get("segundos"))
    # c5-8b: ritmo de Reel. Sin dato, 2 s; fuera del rango del contrato (1,5 a 8 s), se acota en vez de fallar.
    segundos = 2 if segundos is None else min(8, max(1.5, segundos))
    escena: dict[str, Any] = {"tipo": tipo, "texto": candidato.texto, "segundos": segundos}
    if tipo != "cierre" and isinstance(e.get("destacar"), str) and e["destacar"].strip():
        escena["destacar"] = e["destacar"].strip()
    if tipo == "dato":
        escena["numero"] = _numero(e.get("numero"))
        escena["unidad"] = str(e.get("unidad") or "")[:12]
        escena = corregir_dato(escena)
    foto = (fotos or {}).get(e.get("foto")) if isinstance(e.get("foto"), str) else None
    if foto is not None and tipo != "cierre":
        escena["imagen"] = {"src": foto.src, "alt": foto.alt}
    return escena


def objetos_de_lista(texto: str, clave: str) -> list[dict]:
    """VL1 · Los objetos COMPLETOS de la lista `clave` dentro de un JSON a medias (el que llega en streaming).

    Recorre el texto contando llaves fuera de las cadenas (respeta comillas y escapes): un objeto entra recién
    cuando se cerró su llave, así nunca se usa una escena cortada. Lo que no es JSON válido se descarta.
    """
    m = re.search(rf'"{re.escape(clave)}"\s*:\s*\[', texto)
    if not m:
        return []
    salida, profundidad, inicio, en_cadena, escape = [], 0, None, False, False
    for i in range(m.end(), len(texto)):
        c = texto[i]
        if en_cadena:
            escape, en_cadena = (False, True) if escape else (c == "\\", c != '"')
            continue
        if c == '"':
            en_cadena = True
        elif c == "{":
            profundidad += 1
            if profundidad == 1:
                inicio = i
        elif c == "}" and profundidad > 0:
            profundidad -= 1
            if profundidad == 0 and inicio is not None:
                try:
                    obj = json.loads(texto[inicio : i + 1])
                except json.JSONDecodeError:
                    obj = None
                if isinstance(obj, dict):
                    salida.append(obj)
        elif c == "]" and profundidad == 0:
            break
    return salida


def escenas_en_vivo(texto: str, lista: list[Candidato], fotos: Sequence[FotoCandidata] = ()) -> list[dict]:
    """Las escenas que el modelo ya cerró, convertidas como en el guion final. Una escena con id desconocido o
    tipo inválido corta la lista ahí (el orden importa: no se muestra la 3 sin la 2). Para mostrar en vivo,
    «destacar» se quita si no es literal y una foto ya usada no se repite (el guion final lo valida y reintenta)."""
    por_id = {c.id: c for c in lista}
    por_foto = {f.id: f for f in fotos}
    escenas, usadas = [], set()
    for e in objetos_de_lista(texto, "escenas"):
        candidato = por_id.get(e.get("texto"))
        if e.get("tipo") not in TIPOS or candidato is None:
            break
        escena = _escena(e, candidato, por_foto)
        if "destacar" in escena and escena["destacar"] not in escena["texto"]:
            del escena["destacar"]
        if "imagen" in escena:
            if escena["imagen"]["src"] in usadas:
                del escena["imagen"]
            else:
                usadas.add(escena["imagen"]["src"])
        escenas.append(escena)
    return escenas


class _AvisoEscenas:
    """Avisa cada escena cuando aparece o cambia en su lugar (un reintento puede rehacerlas); nunca repite."""

    def __init__(self, lista: list[Candidato], al_escena: Callable[[int, dict], None], fotos: Sequence[FotoCandidata] = ()):
        self.lista, self.al_escena, self.fotos, self.avisadas = lista, al_escena, fotos, {}

    def __call__(self, texto: str) -> None:
        for i, escena in enumerate(escenas_en_vivo(texto, self.lista, self.fotos)):
            if self.avisadas.get(i) != escena:
                self.avisadas[i] = escena
                self.al_escena(i, escena)


def armar_guion(
    dato: Any,
    lista: list[Candidato],
    *,
    marca: str,
    atribucion: str,
    estilo_pedido: str | None,
    fotos: Sequence[FotoCandidata] = (),
    pieza: str = "carrusel",
) -> tuple[dict | None, list[str]]:
    """Convierte la respuesta (con ids) en un guion con los textos exactos y devuelve (guion, motivos)."""
    if not isinstance(dato, dict) or not isinstance(dato.get("escenas"), list) or not dato["escenas"]:
        return None, ["la respuesta debe ser un objeto con la lista 'escenas'"]
    por_id = {c.id: c for c in lista}
    por_foto = {f.id: f for f in fotos}
    fotos_usadas: set[str] = set()
    estilo = estilo_pedido or dato.get("estilo")
    motivos: list[str] = []
    if estilo not in ESTILOS:
        motivos.append(f"'estilo' debe ser uno de {list(ESTILOS)}")
    escenas, usados = [], set()
    for i, e in enumerate(dato["escenas"], start=1):
        if not isinstance(e, dict) or e.get("tipo") not in TIPOS:
            motivos.append(f"escena {i}: 'tipo' debe ser uno de {list(TIPOS)}")
            continue
        candidato = por_id.get(e.get("texto"))
        if candidato is None:
            motivos.append(f"escena {i}: 'texto' debe ser un id de la lista (T… o C…), no texto escrito")
            continue
        if candidato.id in usados:
            motivos.append(f"escena {i}: el id {candidato.id} ya se usó")
        usados.add(candidato.id)
        tipo = e["tipo"]
        if tipo == "cierre" and (not candidato.es_cta or len(candidato.texto) > CIERRE_MAX):
            motivos.append(f"escena {i}: el cierre debe usar un CTA (C… o un texto aprobado de tipo cta corto)")
        if tipo != "cierre" and candidato.id.startswith("C"):
            motivos.append(f"escena {i}: los CTA del catálogo solo van en el cierre")
        foto = e.get("foto")
        if foto not in (None, ""):
            if foto not in por_foto:
                motivos.append(f"escena {i}: 'foto' debe ser un id de la lista de fotos (F…) o no ir")
            elif tipo == "cierre":
                motivos.append(f"escena {i}: el cierre no lleva foto")
            elif foto in fotos_usadas:
                motivos.append(f"escena {i}: la foto {foto} ya se usó")
            fotos_usadas.add(foto)
        escenas.append(_escena(e, candidato, por_foto))
    musica = dato.get("musica")
    if musica not in (None, "") and musica not in pistas_de_la_biblioteca():
        motivos.append("'musica' debe ser un id de la lista de música o \"\"")
    if motivos:
        return None, motivos
    # La duración por tipo de pieza la asegura el código (el modelo solo la recibe como pedido).
    escenas = ajustar_duracion(escenas, *DURACION_POR_PIEZA.get(pieza, DURACION_POR_PIEZA["carrusel"]))
    guion = {"estilo": estilo, "formato": "reel_9x16", "marca": marca, "atribucion": atribucion, "escenas": escenas}
    if musica:
        guion["musica"] = {"pista": musica}
    errores = validar_guion(guion)
    return (None, errores) if errores else (guion, [])


def _al_fragmento(lista, al_rol, al_escena, fotos=(), al_musica=None) -> Callable[[str], None] | None:
    avisos = [
        a
        for a in (
            _AvisoRoles(al_rol) if al_rol else None,
            _AvisoEscenas(lista, al_escena, fotos) if al_escena else None,
            _AvisoMusica(al_musica) if al_musica else None,
        )
        if a
    ]
    if not avisos:
        return None  # sin nadie que escuche no se pide streaming

    def avisar(texto: str) -> None:
        for aviso in avisos:
            aviso(texto)

    return avisar


async def dirigir_video(
    cliente: ClienteLLM,
    textos: Mapping[tuple[int, str], str],
    *,
    idioma: str = "es",
    marca: str = "Fidalia",
    atribucion: str = "",
    estilo_pedido: str | None = None,
    al_rol: Callable[[str, str], None] | None = None,
    al_escena: Callable[[int, dict], None] | None = None,
    fotos: Sequence[FotoCandidata] = (),
    al_musica: Callable[[str], None] | None = None,
    pieza: str = "carrusel",
    publicacion: str | None = None,
) -> ResultadoDirector:
    """Pide el guion al Director (1 llamada, con un reintento si no cumple) y lo devuelve ya validado.

    `al_rol(rol, nota)` (opcional) se llama en vivo cuando el modelo termina de anotar cada rol: es la señal
    real para encender su chip en la interfaz (pide la respuesta en streaming).
    `al_escena(indice, escena)` (opcional, VL1) se llama cuando el modelo cierra cada escena (o la cambia en un
    reintento), ya con el texto literal: la interfaz arma el video en vivo, escena por escena.
    `fotos` (F2) son las fotos del carrusel que puede elegir; sin fotos, el video va sin ellas.
    `al_musica(pista)` (opcional, DM1) se llama en vivo cuando el modelo elige la música.
    `publicacion` (R3) es el tipo de publicación elegido: orienta qué textos elige y el orden.
    Lanza AgenteError (respuesta inválida tras el reintento) o LLMError (cliente).
    """
    if estilo_pedido is not None and estilo_pedido not in ESTILOS:
        raise ValueError(f"estilo_pedido debe ser uno de {ESTILOS}")
    lista = candidatos(textos, idioma)
    armar = lambda d: armar_guion(  # noqa: E731
        d, lista, marca=marca, atribucion=atribucion, estilo_pedido=estilo_pedido, fotos=fotos, pieza=pieza
    )
    dato, resp = await pedir_json(
        cliente,
        "estratega",
        construir_mensajes(lista, estilo_pedido, fotos, pieza, publicacion),
        lambda d: armar(d)[1],
        max_tokens=MAX_TOKENS_DIRECTOR,
        permitir_fallback=True,
        reintentos=1,
        al_fragmento=_al_fragmento(lista, al_rol, al_escena, fotos, al_musica),
    )
    guion, _ = armar(dato)
    assert guion is not None  # pedir_json solo devuelve datos sin motivos
    roles = tuple(roles_en(json.dumps({"roles": dato.get("roles")}, ensure_ascii=False)))
    return ResultadoDirector(guion=guion, roles=roles, modelo=resp.modelo, fallback=resp.fallback)
