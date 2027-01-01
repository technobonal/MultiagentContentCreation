"""Redactor (paso 2): escribe los textos de UN slide y cita los hechos literales que usó.

Recibe el texto completo de los fragmentos que el estratega asignó a ese slide (no la
fuente entera). Devuelve los textos de los campos que normalmente escribe un LLM y los
hechos copiados de la fuente. El código verifica que cada hecho aparezca literal en esos
fragmentos y calcula su rango `inicio`/`fin` (ver verificar_hechos.py).

Si el slide no tiene campos para el redactor (solo imágenes o valores calculados), no se
llama al LLM: se devuelve un resultado vacío.

Reescritura (ciclo de corrección): `redactar_slide` acepta `correcciones`, una lista de
textos con lo que el revisor pidió cambiar. Van al final del mensaje de usuario, así el
prefijo fijo del prompt sigue reutilizándose en el caché.

Respuesta vacía o cortada: a veces el modelo devuelve el texto vacío o cortado (de forma
intermitente, en un slide cualquiera). `pedir_json` no lo reintenta porque repetir el mismo
pedido idéntico lo volvería a cortar; aquí se reintenta UNA vez con una temperatura algo mayor,
para que la segunda respuesta no sea una copia de la primera.

Citas no literales: mientras quedan reintentos, una cita que no aparece literal en los
fragmentos se rechaza y se le devuelve al modelo para que la corrija. En el ÚLTIMO intento ya
no se rechaza (`exigir_citas=False`): esa cita se descarta, se conserva el texto del slide y
queda un aviso en el log. No se inventa respaldo: el revisor de fidelidad verifica el texto del
slide por su cuenta contra los fragmentos. Los errores de estructura (campos, límites, JSON)
sí siguen cortando el run.

Orden del prompt (para el caché de Groq): prompt fijo primero, datos variables al final.
Para que el prefijo se reutilice, el orquestador debe llamar a los slides en SECUENCIA.
"""

import logging
import re
from collections.abc import Collection, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from app.agentes.cliente_llm import ClienteLLM
from app.agentes.comun import AgenteError, Validador, cargar_prompt, largo_permitido, pedir_json
from app.agentes.estratega import Brief
from app.agentes.frases import ABREVIATURAS
from app.agentes.verificar_hechos import HechoUbicado, ubicar_hechos
from app.fuentes.cargador_fuente import FuenteCargada
from app.moldes import guia_redactor

log = logging.getLogger(__name__)

# Tokens de salida que se piden (y se reservan en el límite por minuto).
MAX_TOKENS_REDACTOR = 2000

# Reintentos de CONTENIDO del redactor (campo que se pasa del límite, cita no literal): el reintento le dice al modelo qué
# corregir. El último intento es el tolerante: descarta las citas que no sirven y RECORTA el campo que se pasa del límite
# (`recortar_a_limite`), así que un exceso ya no aborta el run. Con eso alcanza un reintento (cada uno cuesta ~1.500 tokens):
# en las pruebas con un PDF ni tres intentos evitaban que `cuerpo` saliera con 275 o 344 caracteres de 220.
REINTENTOS_CONTENIDO_REDACTOR = 1

# Recorte: se corta en la última oración completa si deja al menos RECORTE_MIN_ORACION del límite; una idea terminada vale
# más que una más larga a medias (pedido de Frank, 2026-12-25). Si no hay, en una coma o un espacio con «…», siempre que
# deje al menos RECORTE_MIN_FRACCION.
RECORTE_MIN_ORACION = 0.35
RECORTE_MIN_FRACCION = 0.5

# Caracteres por palabra (con su espacio) para traducir un límite de caracteres a palabras en el pedido al modelo.
CARACTERES_POR_PALABRA = 7

# Final de oración dentro de un campo: signo de cierre (con comilla o paréntesis opcional) seguido de un blanco o del final.
_FIN_ORACION = re.compile(r"[.!?…][\"')\]»”]?(?=\s|$)")

_ABREVIATURAS_RECORTE = ABREVIATURAS | {"art", "arts", "etc"}

# Temperatura del primer intento y del reintento tras una respuesta vacía o cortada.
TEMPERATURA_REDACTOR = 0.2
TEMPERATURA_REINTENTO = 0.5

# Cuántas veces más se pide el slide si la respuesta llega vacía o cortada.
REINTENTOS_SALIDA_TRUNCADA = 1

# Límites de los hechos citados.
MAX_HECHOS = 6
HECHO_MAX_CHARS = 300

# Cuántos caracteres de una cita descartada se escriben en el log (para no inflarlo).
CITA_LOG_MAX_CHARS = 120


@dataclass(frozen=True)
class TextoSlide:
    """Resultado del redactor para un slide."""

    numero: int
    campos: dict[str, str]  # nombre de campo (sin llaves) -> texto
    hechos: tuple[HechoUbicado, ...]  # hechos verificados, con su rango en la fuente
    modelo: str  # modelo que realmente contestó ("" si no hubo llamada)
    fallback: bool
    # Escalera, tanda 2: cómo se arregló el slide en una corrección (None en la redacción original). Viaja en
    # `texto_propuesto.payload.arreglo`: agente, agente_estricto, quito_frase, frase_fuente, frase_traducida.
    arreglo: str | None = None


def campos_del_redactor(slide: dict) -> list[tuple[str, int]]:
    """Campos del slide que escribe el LLM: (nombre sin llaves, longitud máxima)."""
    campos = []
    # Solo los campos de texto cuyo valor viene del LLM (no imágenes ni valores calculados o dados por el usuario).
    for c in slide["campos"]:
        if c["tipo"] == "texto" and c["origen_valor"] == "llm":
            campos.append((c["nombre"].strip("{}"), c["longitud_max"]))
    return campos


def palabras_para(maximo: int) -> int:
    """Palabras que caben con holgura en `maximo` caracteres (en español, unos 7 caracteres por palabra con su espacio)."""
    return max(3, round(maximo / CARACTERES_POR_PALABRA))


def construir_mensajes(
    entrada: dict,
    brief: Brief,
    slide: dict,
    campos: list[tuple[str, int]],
    fragmentos: list,
    correcciones: tuple[str, ...] = (),
    lecciones: str = "",
) -> list[dict[str, str]]:
    """Arma los mensajes: prompt fijo (system) y datos variables del slide al final (user).

    `correcciones` (opcional) son los cambios que pidió el revisor; se añaden al final del
    mensaje de usuario para no alterar el prefijo reutilizable por el caché.
    `lecciones` (opcional, plan A6) es el bloque de lecciones aprobadas; va al final, por el mismo motivo.
    """
    # El límite también va en palabras: los modelos cuentan caracteres muy mal y palabras bastante mejor.
    lista_campos = "\n".join(
        f"- {nombre} (máximo {maximo} caracteres, unas {palabras_para(maximo)} palabras)" for nombre, maximo in campos
    )
    # Cada fragmento va delimitado y con su número, para que el modelo cite del texto correcto.
    bloques = "\n\n".join(f"[Fragmento {f.indice}]\n{f.texto}" for f in fragmentos)
    usuario = (
        f"Ángulo: {brief.angulo}\n"
        f"Tono: {brief.tono}\n"
        f"Idioma de salida: {entrada['fuente']['idioma_salida']}\n"
        f"Slide {slide['numero']}, rol: {slide['rol']}\n"
        f"{guia_redactor(slide, corrigiendo=bool(correcciones))}"
        f"Campos a escribir:\n{lista_campos}\n\n"
        f"Fragmentos de la fuente:\n{bloques}"
    )
    # Reescritura: se agregan las correcciones al final, sin permitir hechos fuera de los fragmentos.
    if correcciones:
        lista = "\n".join(f"- {c}" for c in correcciones)
        usuario += (
            # Sin el recordatorio de idioma, ante «no aparece en la fuente» el redactor copiaba la fuente en su
            # idioma (run_49473dd2). Va antes de la lista: las correcciones quedan al final.
            f"\n\nEscribe SIEMPRE en el idioma de salida ({entrada['fuente']['idioma_salida']}): traduce lo que dicen "
            "los fragmentos; nunca copies la fuente en otro idioma. Solo las citas de «hechos» van en el idioma original."
            "\nCorrecciones requeridas (aplícalas al reescribir; "
            f"no uses hechos que no estén en los fragmentos):\n{lista}"
        )
    # Lecciones aprendidas (A6): al final del user, nunca en el system, para no romper el caché por prefijo.
    usuario += lecciones
    return [
        {"role": "system", "content": cargar_prompt("redactor")},
        {"role": "user", "content": usuario},
    ]


def _es_abreviatura(antes: str) -> bool:
    """El punto que sigue a `antes` es de una abreviatura («art.», «Dr.»), no el fin de la oración."""
    palabras = antes.split()
    return bool(palabras) and palabras[-1].lower().strip("(«\"'") in _ABREVIATURAS_RECORTE


def recortar_a_limite(texto: str, maximo: int) -> str:
    """Recorta `texto` para que quepa en `maximo` caracteres sin inventar nada: siempre es un prefijo del original.

    Prefiere cortar al final de una oración; si eso deja muy poco texto, corta en la última coma,
    punto y coma o espacio y cierra con «…». Solo como último recurso corta en seco. Un texto que ya cabe no se toca.
    """
    texto = texto.strip()
    if len(texto) <= maximo:
        return texto
    minimo = int(maximo * RECORTE_MIN_FRACCION)
    # 1) Última oración completa que quepa, si conserva buena parte del límite.
    ventana = texto[: maximo + 1]
    finales = [m.end() for m in _FIN_ORACION.finditer(ventana)
               if m.end() <= maximo and not _es_abreviatura(ventana[: m.start()])]
    if finales and finales[-1] >= int(maximo * RECORTE_MIN_ORACION):
        return texto[: finales[-1]].strip()
    # 2) Última coma, punto y coma o espacio, dejando lugar para «…».
    ventana = texto[: maximo - 1]
    for separadores in (",;:", " "):
        corte = max(ventana.rfind(s) for s in separadores)
        if corte >= minimo:
            return texto[:corte].rstrip(" ,;:") + "…"
    # 3) Corte en seco.
    return texto[: maximo - 1].rstrip() + "…"


# Palabras que unen una frase en español y portugués. Un título de cuatro palabras o más sin ninguna (y sin signos) quedó
# cortado: «Conoce derechos responsabilidades médicas». Medido en 350 títulos de 230 runs: marca 4, todos mal escritos.
_CONECTORES = frozenset(
    "a al ante bajo con contra de del desde durante e el en entre es hacia hasta la las lo los mas más me mi mis ni no o "
    "os para pero por porque que qué se sea según si sí sin sobre son su sus te tu tus tú u un una unas uno unos y ya como "
    "cómo cuando cuándo donde dónde cada tras hay está están ser fue quien quién cual cuál muy todo toda todos todas este "
    "esta estos estas ese esa eso ao aos à às da das do dos na nas nos em com ou as um uma uns umas seu sua seus suas você "
    "não mais pelo pela pelos pelas é são quem qual até sem sob".split())
_PALABRAS_TITULO = re.compile(r"[^\W\d_]+")
_SIGNOS_TITULO = re.compile(r"[:,;.\-–—?!¿¡&+/|]")


def titulo_cortado(titulo: str, idioma: str) -> bool:
    """True si al título le faltan las palabras que unen la frase. Solo en los idiomas cuyas palabras conocemos."""
    palabras = _PALABRAS_TITULO.findall(titulo.lower())
    return (idioma[:2] in ("es", "pt") and len(palabras) >= 4 and not _SIGNOS_TITULO.search(titulo)
            and _CONECTORES.isdisjoint(palabras))


def motivos_titulo(dato: Any, idioma: str) -> list[str]:
    """El motivo de reintento de un título cortado (vacía = está bien, o la respuesta ya falla por otra cosa)."""
    campos = dato.get("campos") if isinstance(dato, dict) else None
    titulo = campos.get("titulo") if isinstance(campos, dict) else None
    if not isinstance(titulo, str) or not titulo_cortado(titulo, idioma):
        return []
    return [f"al título «{titulo}» le faltan palabras (artículos, preposiciones o «y»); escríbelo como una frase natural, con menos ideas si no entra"]


def slide_de_cierre(ficha: dict) -> int | None:
    """El slide que cierra el carrusel: el que lleva el CTA, si hay otros antes. None en una pieza de un solo slide."""
    numeros = [s["numero"] for s in ficha["slides"] if any(n == "cta" for n, _ in campos_del_redactor(s))]
    return numeros[0] if numeros and any(s["numero"] < numeros[0] for s in ficha["slides"]) else None


def bloque_cierre(ficha: dict, contados: Mapping[int, Mapping[str, str]], slides: Collection[int]) -> str:
    """Para la parte VARIABLE del mensaje (como las lecciones): lo que el carrusel ya contó, si entre `slides` está el
    cierre. Ese slide solo tiene título e invitación, así que un tema nuevo ahí queda prometido y sin contar."""
    cierre = slide_de_cierre(ficha)
    if cierre is None or cierre not in slides:
        return ""
    titulos = [" ".join(filter(None, (c.get("numero"), c.get("titulo")))) for n, c in sorted(contados.items()) if n < cierre]
    lista = "; ".join(f"«{t}»" for t in titulos if t)
    if not lista:
        return ""
    return (f"\nEl slide {cierre} cierra el carrusel, que ya contó: {lista}. Su título retoma esa idea con otras palabras, sin "
            "abrir un tema nuevo, y su CTA invita solo a lo que se contó.")


def validar_redaccion(
    dato: Any,
    campos: list[tuple[str, int]],
    fragmentos: list,
    exigir_citas: bool = True,
    exigir_longitud: bool | None = None,
) -> list[str]:
    """Comprueba el JSON del redactor y devuelve los motivos de rechazo (lista vacía = válido).

    `exigir_citas=True` rechaza las citas no literales o de más de HECHO_MAX_CHARS (así un reintento
    le pide al modelo que cite bien); con False se aceptan y `redactar_slide` las descarta.
    `exigir_longitud` (por defecto, igual que `exigir_citas`) rechaza el campo que se pasa de su
    límite; con False se acepta y `redactar_slide` lo recorta. Claves, tipos y cantidad de citas
    se exigen siempre.
    """
    if exigir_longitud is None:
        exigir_longitud = exigir_citas
    # Debe ser un objeto.
    if not isinstance(dato, dict):
        return ["la respuesta debe ser un objeto JSON"]
    motivos: list[str] = []

    textos = dato.get("campos")
    if not isinstance(textos, dict):
        motivos.append("'campos' debe ser un objeto")
    else:
        esperados = {nombre for nombre, _ in campos}
        # Deben estar exactamente los campos pedidos.
        if set(textos) != esperados:
            motivos.append(f"'campos' debe tener exactamente estas claves: {sorted(esperados)} (recibido {sorted(textos)})")
        # Cada campo pedido: texto no vacío y dentro de su límite.
        for nombre, maximo in campos:
            valor = textos.get(nombre)
            if valor is None:
                continue  # su ausencia ya se informó arriba
            if not isinstance(valor, str) or not valor.strip():
                motivos.append(f"el campo '{nombre}' debe ser un texto no vacío")
            # Sin exigir la longitud (último intento) el exceso no se rechaza: `redactar_slide` recorta el campo.
            elif len(valor.strip()) > largo_permitido(maximo) and exigir_longitud:
                motivos.append(
                    f"el campo '{nombre}' supera {maximo} caracteres ({len(valor.strip())}); reescríbelo con unas "
                    f"{palabras_para(maximo)} palabras como máximo, quitando ideas o elementos de la lista en vez de comprimirlos"
                )

    hechos = dato.get("hechos")
    if not isinstance(hechos, list) or not all(isinstance(h, str) for h in hechos):
        motivos.append("'hechos' debe ser una lista de textos")
        return motivos
    # Cantidad y longitud de las citas.
    if len(hechos) > MAX_HECHOS:
        motivos.append(f"'hechos' tiene {len(hechos)} citas y el máximo es {MAX_HECHOS}")
    # Modo tolerante (último intento): una cita demasiado larga tampoco aborta el run, `redactar_slide` la descarta.
    largos = [h for h in hechos if len(h) > HECHO_MAX_CHARS]
    if largos and exigir_citas:
        motivos.append(f"hay citas de más de {HECHO_MAX_CHARS} caracteres; usa citas más cortas")

    # Modo tolerante: no se rechaza por citas no literales (se descartarán al ubicarlas).
    if not exigir_citas:
        return motivos

    # Verificación literal contra los fragmentos del slide.
    _, faltan = ubicar_hechos(hechos, fragmentos)
    # Se muestran recortadas para no inflar el mensaje de corrección.
    for h in faltan:
        motivos.append(f"la cita «{h[:80]}» no aparece literal en los fragmentos; cópiala exactamente o quítala")
    return motivos


async def _pedir_redaccion(
    cliente: ClienteLLM,
    mensajes: list[dict[str, str]],
    validar: Validador,
    validar_ultimo: Validador | None = None,
) -> tuple[Any, Any]:
    """Pide la redacción al LLM y reintenta si la respuesta llega vacía o cortada.

    Solo se reintenta el código `salida_truncada`; cualquier otro error (JSON inválido tras sus
    reintentos, fallos del cliente) se propaga sin tocar. El reintento usa una temperatura mayor.
    `validar_ultimo` (opcional) es el validador tolerante que `pedir_json` aplica en el último
    intento de cada pedido. Devuelve (dato_validado, respuesta), igual que `pedir_json`.
    """
    # Intento inicial más los reintentos permitidos por salida vacía o cortada.
    for intento in range(REINTENTOS_SALIDA_TRUNCADA + 1):
        try:
            return await pedir_json(
                cliente,
                "redactor",
                mensajes,
                validar,
                max_tokens=MAX_TOKENS_REDACTOR,
                permitir_fallback=True,
                temperatura=TEMPERATURA_REDACTOR if intento == 0 else TEMPERATURA_REINTENTO,
                reintentos=REINTENTOS_CONTENIDO_REDACTOR,
                validar_ultimo=validar_ultimo,
            )
        except AgenteError as exc:
            # Otro tipo de fallo, o ya no quedan reintentos: se deja pasar el error tal cual.
            if exc.codigo != "salida_truncada" or intento == REINTENTOS_SALIDA_TRUNCADA:
                raise
            log.warning("Redactor: respuesta vacía o cortada; se reintenta (intento %d)", intento + 2)
    raise AssertionError("inalcanzable: el bucle siempre devuelve o lanza")  # pragma: no cover


def bloque_evitar(terminos: Sequence[str]) -> str:
    """Aviso de las palabras que la marca no usa, para la parte VARIABLE del mensaje (como las lecciones). Así el
    redactor no las escribe y no hace falta una ronda de corrección (`comprobar_marca` igual las revisa después)."""
    if not terminos:
        return ""
    return "\nLa marca NO usa estas palabras ni giros; no los escribas: " + ", ".join(f"«{t}»" for t in terminos) + "."


async def redactar_slide(
    cliente: ClienteLLM,
    entrada: dict,
    resolucion,
    fuente: FuenteCargada,
    brief: Brief,
    numero: int,
    correcciones: tuple[str, ...] = (),
    lecciones: str = "",
) -> TextoSlide:
    """Redacta el slide `numero` con los fragmentos que le asignó el estratega.

    `correcciones` (opcional) activa la reescritura: lo que el revisor pidió cambiar.
    Con fallback permitido (un run caído pesa más que mezclar familias; queda registrado en
    `TextoSlide.modelo`). Una respuesta vacía o cortada se reintenta una vez. Las citas no literales o
    demasiado largas NO provocan un reintento (cuesta ~1.500 tokens y nada aguas abajo usa las citas del
    redactor: el revisor verifica por su cuenta): se descartan con aviso en el log. Solo se reintenta por
    estructura o por un campo que se pasa del límite; si el exceso sigue, el campo se recorta.
    Lanza AgenteError (salida truncada o inválida) o LLMError (cliente).
    """
    slide = next(s for s in resolucion.ficha["slides"] if s["numero"] == numero)
    campos = campos_del_redactor(slide)
    # Sin campos para el LLM no se gasta una llamada.
    if not campos:
        return TextoSlide(numero, {}, (), "", False)

    # Fragmentos asignados a este slide, en el orden que dio el estratega.
    fragmentos = [fuente.fragmentos[i] for i in brief.fragmentos_por_slide[numero]]
    mensajes = construir_mensajes(entrada, brief, slide, campos, fragmentos, tuple(correcciones), lecciones)

    # Primer intento: exige estructura y longitud, pero no reintenta por citas. Último: tolera también la longitud.
    dato, resp = await _pedir_redaccion(
        cliente,
        mensajes,
        lambda d: validar_redaccion(d, campos, fragmentos, exigir_citas=False, exigir_longitud=True)
        or motivos_titulo(d, entrada["fuente"]["idioma_salida"]),
        lambda d: validar_redaccion(d, campos, fragmentos, exigir_citas=False, exigir_longitud=False),
    )
    return _texto_slide(numero, campos, fragmentos, dato, resp)


def _texto_slide(numero: int, campos: list[tuple[str, int]], fragmentos: list, dato: dict, resp: Any) -> TextoSlide:
    """Arma el `TextoSlide` a partir de una respuesta ya validada (la comparten `redactar_slide` y `redactar_lote`).

    Ubica las citas literales (descarta las que no lo son, con aviso) y recorta el campo que se pase del límite.
    """
    # Una cita de más de HECHO_MAX_CHARS se descarta sin ubicarla.
    largos = [h for h in dato["hechos"] if len(h) > HECHO_MAX_CHARS]
    ubicados, faltan = ubicar_hechos([h for h in dato["hechos"] if len(h) <= HECHO_MAX_CHARS], fragmentos)
    faltan = [*faltan, *largos]
    # Las citas que siguen sin ser literales se descartan; el texto del slide se conserva y queda constancia.
    if faltan:
        log.warning(
            "Redactor: slide %s, %d cita(s) no literal(es) o demasiado larga(s) descartada(s): %s",
            numero, len(faltan), [h[:CITA_LOG_MAX_CHARS] for h in faltan],
        )
    # Un campo que sigue pasándose del límite tras el reintento se recorta (prefijo del original, nunca texto nuevo).
    textos = {}
    for nombre, maximo in campos:
        original = dato["campos"][nombre].strip()
        textos[nombre] = original if len(original) <= largo_permitido(maximo) else recortar_a_limite(original, maximo)
        if textos[nombre] != original:
            log.warning(
                "Redactor: slide %s, campo '%s' recortado de %d a %d caracteres (límite %d) tras el reintento",
                numero, nombre, len(original), len(textos[nombre]), maximo,
            )
    return TextoSlide(
        numero=numero,
        campos=textos,
        hechos=tuple(ubicados),
        modelo=resp.modelo,
        fallback=resp.fallback,
    )

# ---------------------------------------------------------------------------
# CR1 · Corrección en lote: varios slides marcados en UNA llamada
# ---------------------------------------------------------------------------
# Medido en 38 runs: el corrector hacía ~5 llamadas por run (una por slide marcado), cada una con el prompt fijo entero.
# En lote, el prompt fijo y los fragmentos compartidos van una sola vez. Lotes chicos (config.CORRECCION_LOTE_MAX):
# qwen tiene un límite de ~1.000 tokens de SALIDA por minuto y cada slide reescrito son unos 300.
# Un slide del lote que no cumple (estructura o longitud) NO hace reintentar el lote: queda afuera y el ciclo lo
# corrige por el camino de siempre (`redactar_slide`, con su reintento). Así se reintenta solo lo que falló.

# Tokens de salida reservados por slide del lote, más un colchón para el envoltorio del JSON. Cada slide reescrito usa
# ~300; con 900 (run_7cefd8dd) el lote reservaba 3.000 y esperó 44,6 s de cupo. Si no alcanza, la salida llega cortada
# (`salida_truncada`) y esos slides se corrigen de a uno: nunca se pierde una corrección.
MAX_TOKENS_LOTE_POR_SLIDE = 500
MAX_TOKENS_LOTE_COLCHON = 200


@dataclass(frozen=True)
class PedidoLote:
    """Un slide a reescribir dentro del lote: su número y lo que pidió el revisor."""

    numero: int
    correcciones: tuple[str, ...]


def construir_mensajes_lote(
    entrada: dict,
    brief: Brief,
    slides: list[tuple[dict, list[tuple[str, int]], list, tuple[str, ...]]],
    lecciones: str = "",
) -> list[dict[str, str]]:
    """Mensajes de la reescritura en lote. El system es el MISMO prompt del redactor (caché de Groq).

    `slides`: (slide de la ficha, campos, fragmentos, correcciones) por cada slide del lote.
    Los fragmentos compartidos entre slides se envían una sola vez.
    """
    idioma = entrada["fuente"]["idioma_salida"]
    unicos = {f.indice: f for _, _, frs, _ in slides for f in frs}
    bloques = "\n\n".join(f"[Fragmento {i}]\n{unicos[i].texto}" for i in sorted(unicos))
    partes = []
    for slide, campos, frs, correcciones in slides:
        lista_campos = "\n".join(
            f"- {nombre} (máximo {maximo} caracteres, unas {palabras_para(maximo)} palabras)" for nombre, maximo in campos
        )
        lista_corr = "\n".join(f"- {c}" for c in correcciones)
        partes.append(
            f"### Slide {slide['numero']}, rol: {slide['rol']}\n"
            f"{guia_redactor(slide, corrigiendo=True)}"
            f"Usa SOLO los fragmentos: {', '.join(str(f.indice) for f in frs)}\n"
            f"Campos a escribir:\n{lista_campos}\n"
            f"Correcciones requeridas (no uses hechos que no estén en sus fragmentos):\n{lista_corr}"
        )
    numeros = ", ".join(str(s["numero"]) for s, _, _, _ in slides)
    usuario = (
        f"Ángulo: {brief.angulo}\n"
        f"Tono: {brief.tono}\n"
        f"Idioma de salida: {idioma}\n\n"
        f"REESCRITURA EN LOTE de los slides {numeros}. Responde SOLO con este JSON:\n"
        '{"slides": [{"numero": <n>, "campos": {...}, "hechos": [...]}, ...]}\n'
        "Un objeto por slide; «campos» y «hechos» siguen exactamente las reglas de siempre, y cada cita sale "
        "solo de los fragmentos de ESE slide.\n"
        f"Escribe SIEMPRE en el idioma de salida ({idioma}): traduce lo que dicen los fragmentos; nunca copies la "
        "fuente en otro idioma. Solo las citas de «hechos» van en el idioma original.\n\n"
        f"Fragmentos de la fuente:\n{bloques}\n\n" + "\n\n".join(partes)
    )
    usuario += lecciones
    return [
        {"role": "system", "content": cargar_prompt("redactor")},
        {"role": "user", "content": usuario},
    ]


def validar_lote(dato: Any, numeros: list[int]) -> list[str]:
    """Solo la ESTRUCTURA del lote (un objeto por slide pedido). El contenido de cada slide se juzga aparte."""
    if not isinstance(dato, dict) or not isinstance(dato.get("slides"), list):
        return ["la respuesta debe ser un objeto con la lista 'slides'"]
    vistos = [s.get("numero") for s in dato["slides"] if isinstance(s, dict)]
    if sorted(n for n in vistos if isinstance(n, int)) != sorted(numeros) or len(vistos) != len(dato["slides"]):
        return [f"'slides' debe tener un objeto por cada slide {sorted(numeros)} (recibido {vistos})"]
    return []


async def redactar_lote(
    cliente: ClienteLLM,
    entrada: dict,
    resolucion,
    fuente: FuenteCargada,
    brief: Brief,
    pedidos: Sequence[PedidoLote],
    lecciones: str = "",
) -> dict[int, TextoSlide]:
    """Reescribe varios slides en una llamada. Devuelve SOLO los slides que salieron bien.

    Un slide sin campos del LLM no se pide. Un slide cuya parte de la respuesta no cumple (falta un campo, se pasa
    del límite) no se devuelve: el llamador lo corrige por el camino individual. Sin reintentos del lote entero.
    Lanza AgenteError (salida truncada o JSON inválido) o LLMError (cliente): el llamador vuelve al camino individual.
    """
    slides = []
    for pedido in pedidos:
        slide = next(s for s in resolucion.ficha["slides"] if s["numero"] == pedido.numero)
        campos = campos_del_redactor(slide)
        if not campos:
            continue
        fragmentos = [fuente.fragmentos[i] for i in brief.fragmentos_por_slide[pedido.numero]]
        slides.append((slide, campos, fragmentos, pedido.correcciones))
    if not slides:
        return {}

    numeros = [s["numero"] for s, _, _, _ in slides]
    dato, resp = await pedir_json(
        cliente,
        "redactor",
        construir_mensajes_lote(entrada, brief, slides, lecciones),
        lambda d: validar_lote(d, numeros),
        max_tokens=MAX_TOKENS_LOTE_POR_SLIDE * len(slides) + MAX_TOKENS_LOTE_COLCHON,
        permitir_fallback=True,
        temperatura=TEMPERATURA_REDACTOR,
        reintentos=0,
    )
    por_numero = {s["numero"]: s for s in dato["slides"]}
    resultado: dict[int, TextoSlide] = {}
    for slide, campos, fragmentos, _ in slides:
        parte = por_numero[slide["numero"]]
        motivos = (validar_redaccion(parte, campos, fragmentos, exigir_citas=False, exigir_longitud=True)
                   or motivos_titulo(parte, entrada["fuente"]["idioma_salida"]))
        if motivos:
            log.info("Redactor en lote: el slide %s vuelve al camino individual: %s", slide["numero"], "; ".join(motivos)[:200])
            continue
        resultado[slide["numero"]] = _texto_slide(slide["numero"], campos, fragmentos, parte, resp)
    return resultado
