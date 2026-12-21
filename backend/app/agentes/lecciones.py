"""lecciones.py — Aprendizaje a partir de rechazos y excepciones (plan A6).

Convierte las decisiones que una persona tomó contra los agentes (registradas en
`datos/rechazos.jsonl`, ver `runs/rechazos.py`) en LECCIONES cortas, una por agente
responsable. El flujo:

    rechazos.jsonl → destilar() → lecciones candidatas → una persona APRUEBA pocas
                   → lecciones.json → bloque_prompt() al final del mensaje de usuario

M3.6 (pedido de Frank, 2026-12-06): el sistema aprende de CADA problema, no solo de los rechazos.
`candidatas_de_problemas()` lee `metricas_runs.jsonl` y propone una lección por error REPETIDO (mismo
agente y dimensión en `REPETIDO_MIN_RUNS` runs o más) y otra para el revisor si el asesor marcó frases.
El texto es una regla FIJA por dimensión (no el ejemplo del run): así la clave agente+texto no cambia
de un run a otro y una lección ya decidida no vuelve a aparecer. La prueba va aparte, en `evidencia`.

Principios (plan A6):
- Solo viajan al modelo las lecciones que una persona aprobó (`estado == "aprobada"`).
- Pocas por agente (tope `LECCIONES_MAX_POR_AGENTE`, se empieza en 5): no ahogar la señal.
- Van en la parte VARIABLE del prompt (el mensaje de usuario), NUNCA en el `system`: el
  caché por prefijo de Groq exige que el prefijo no cambie (ver `agentes/comun.py`).
- La destilación es por código, sin LLM y sin red: la lección candidata es un borrador que
  la persona pule al aprobar. Lo comprobable (una frase prohibida, un límite) debería pasar
  a regla de código determinista; eso es A6.3.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import asdict, dataclass, replace
from pathlib import Path
from typing import Any

from app import config
from app.almacen import AlmacenError, crear_almacen

# Agentes que un rechazo puede señalar (mismo conjunto que `runs/aprobacion.RESPONSABLES`).
AGENTES = ("estratega", "redactor", "director_arte", "revisor")
# Largo máximo del texto de una lección: entra entera en el prompt sin inflarlo.
TEXTO_MAX = 200
ESTADOS = ("candidata", "aprobada", "descartada")


@dataclass(frozen=True)
class Leccion:
    """Una lección corta para un agente, nacida de una decisión humana contra él."""

    agente: str  # uno de AGENTES
    texto: str  # instrucción breve, en el idioma de la persona
    origen: str  # run_id de donde salió
    fecha: str  # ISO del registro de origen
    estado: str = "candidata"  # candidata | aprobada | descartada
    evidencia: str = ""  # de dónde sale (veces, runs, un ejemplo); se muestra a la persona, no viaja al prompt
    dueno: str = "local"  # SD1c-2: id del usuario que la decidió; solo viaja a los prompts de sus runs


CLAVE_NUBE = "aprendizaje/lecciones.json"


def _norm(texto: str) -> str:
    """Clave para comparar lecciones: sin espacios de más y sin distinguir mayúsculas."""
    return re.sub(r"\s+", " ", texto).strip().casefold()


def _recortar(texto: str) -> str:
    """Colapsa espacios y recorta a TEXTO_MAX sin cortar una palabra por la mitad."""
    limpio = re.sub(r"\s+", " ", texto).strip()
    if len(limpio) <= TEXTO_MAX:
        return limpio
    cortado = limpio[:TEXTO_MAX].rsplit(" ", 1)[0]
    return (cortado or limpio[:TEXTO_MAX]).rstrip(" ,.;:") + "…"


# M3.6b: un motivo más corto que esto no enseña nada («por qué», «ok»).
MOTIVO_MIN = 8
# Motivos que son el informe del semáforo pegado (no una opinión de la persona): todos enseñan lo mismo.
_INFORME_CITA = re.compile(r"No verificada \(sin cita literal", re.IGNORECASE)
REGLA_CITA_LITERAL = ("Al respaldar una frase, copiá la cita EXACTA de la fuente, letra por letra y sin parafrasear: "
                      "una cita no literal deja la frase sin verificar.")


def destilar(registro: Mapping[str, Any]) -> Leccion | None:
    """Convierte una línea de `rechazos.jsonl` en una lección candidata, o None si no se puede atribuir.

    - Un "rechazo" culpa al `responsable` que indicó la persona; sin responsable no se sabe a qué
      agente enseñarle, así que se descarta (la decisión igual quedó guardada en el jsonl).
    - Una "excepcion" (aprobó con el semáforo en rojo) enseña al REVISOR: marcó en rojo algo que una
      persona dio por bueno. Si además señaló otro responsable, se respeta.
    """
    motivo = str(registro.get("motivo") or "").strip()
    if len(motivo) < MOTIVO_MIN:
        return None  # vacío o demasiado corto para enseñar algo (la decisión igual quedó en el jsonl)
    origen, fecha = str(registro.get("run_id") or ""), str(registro.get("fecha") or "")
    clase = "Excepción" if registro.get("tipo") == "excepcion" else "Rechazo"
    evidencia = f"{clase} del run {origen}"  # el motivo ya es el texto de la lección: no se repite
    # El informe del semáforo pegado como motivo: la lección es siempre la misma, para el revisor (con el informe).
    if _INFORME_CITA.search(motivo):
        return Leccion("revisor", REGLA_CITA_LITERAL, origen, fecha, evidencia=f"{evidencia}: {_recortar(motivo)}")
    tipo = registro.get("tipo", "rechazo")
    responsable = registro.get("responsable")
    if responsable not in AGENTES:
        responsable = "revisor" if tipo == "excepcion" else None
    if responsable is None:
        return None
    esperado = str(registro.get("esperado") or "").strip()
    texto = f"{motivo} → se esperaba: {esperado}" if esperado else motivo
    return Leccion(agente=responsable, texto=_recortar(texto), origen=origen, fecha=fecha, evidencia=evidencia)


def candidatas(registros: Iterable[Mapping[str, Any]]) -> list[Leccion]:
    """Lecciones candidatas de una tanda de registros, sin repetir (misma agente+texto)."""
    vistas: set[tuple[str, str]] = set()
    salida: list[Leccion] = []
    for reg in registros:
        lec = destilar(reg)
        if lec is None:
            continue
        clave = (lec.agente, _norm(lec.texto))
        if clave in vistas:
            continue
        vistas.add(clave)
        salida.append(lec)
    return salida


# M3.6: cuántos runs distintos tienen que repetir un error para proponer una lección.
REPETIDO_MIN_RUNS = 2

# Regla fija por dimensión de la rúbrica: lo que el agente debería hacer distinto. Sin regla, una genérica.
REGLAS_POR_DIMENSION = {
    "fidelidad": "No agregues datos, lugares ni detalles que la fuente no dice: si un dato no está en los "
                 "fragmentos, no lo escribas.",
    "atribucion_licencia": "Atribuí cada dato a la fuente tal como figura y no inventes autores ni licencias.",
    "claridad": "Una idea por frase, con palabras simples y sin rodeos.",
    "gancho": "Que la portada prometa un beneficio concreto en pocas palabras.",
    "gancho_slide2": "Que el slide 2 confirme la promesa de la portada con un dato de la fuente.",
    "valor_guardable": "Que cada slide deje algo útil para guardar: un dato, un paso o una regla.",
    "estructura": "Respetá la estructura pedida: portada, desarrollo y cierre con llamado a la acción.",
    "longitud": "Respetá el largo máximo de cada campo; recortá antes de entregar.",
    "idioma": "Escribí todo en el idioma pedido, sin mezclar idiomas.",
    "marca": "Usá el tono y las palabras de la marca; evitá las que la marca prohíbe.",
    "variedad": "No repitas la misma estructura de frase ni las mismas palabras entre slides.",
}
# El asesor (segunda opinión) marcó frases que el revisor dio por buenas.
REGLA_ASESOR = ("Antes de respaldar una frase, buscá en la cita cada dato concreto (cifra, lugar, nombre); "
                "si alguno no aparece, no la respaldes.")


def _regla(dimension: str) -> str:
    """Texto fijo de la lección para una dimensión (genérico si no hay uno propio)."""
    return REGLAS_POR_DIMENSION.get(dimension, f"Cuidá «{dimension}»: el revisor lo marcó en varios runs.")


def candidatas_de_problemas(metricas: Iterable[Mapping[str, Any]], min_runs: int = REPETIDO_MIN_RUNS) -> list[Leccion]:
    """Lecciones candidatas que salen de los problemas guardados en las métricas (M3.6), sin LLM.

    - Error repetido: mismo agente y dimensión en `min_runs` runs o más → la regla de esa dimensión.
    - Alertas del asesor en algún run → la regla del revisor (dejó pasar algo que otra mirada vio).
    `origen` y `fecha` son los del último run donde apareció; `evidencia` cuenta veces y runs con un ejemplo.
    """
    grupos: dict[tuple[str, str], list[tuple[Mapping[str, Any], Mapping[str, Any]]]] = {}
    alertas: list[tuple[Mapping[str, Any], Mapping[str, Any]]] = []
    for m in sorted(metricas, key=lambda m: str(m.get("fecha") or "")):
        for h in m.get("hallazgos") or []:
            if isinstance(h, Mapping) and h.get("responsable") in AGENTES and h.get("dimension"):
                grupos.setdefault((h["responsable"], str(h["dimension"])), []).append((m, h))
        alertas += [(m, a) for a in m.get("alertas_asesor") or [] if isinstance(a, Mapping)]

    def leccion(agente: str, texto: str, casos: list, que: str) -> Leccion:
        runs = list(dict.fromkeys(str(m.get("run_id") or "") for m, _ in casos))
        ultimo_run, ultimo = casos[-1]
        ejemplo = str(ultimo.get("explicacion") or "").strip()
        evidencia = f"{len(casos)} {que} en {len(runs)} run(s)" + (f". Último: {_recortar(ejemplo)}" if ejemplo else "")
        return Leccion(agente=agente, texto=_recortar(texto), origen=runs[-1],
                       fecha=str(ultimo_run.get("fecha") or ""), evidencia=evidencia)

    salida = []
    for (agente, dimension), casos in grupos.items():
        if len({str(m.get("run_id") or "") for m, _ in casos}) >= max(1, min_runs):
            salida.append(leccion(agente, _regla(dimension), casos, f"hallazgos de «{dimension}»"))
    if alertas:
        salida.append(leccion("revisor", REGLA_ASESOR, alertas, "alertas del asesor"))
    # Lo más reciente primero: es lo que la persona tiene fresco.
    salida.sort(key=lambda lec: lec.fecha, reverse=True)
    return salida


def aprobadas_de(lecciones: Sequence[Leccion], agente: str, tope: int) -> list[str]:
    """Textos de las lecciones aprobadas de un agente, de la más nueva a la más vieja, hasta `tope`."""
    aprobadas = [lec for lec in lecciones if lec.agente == agente and lec.estado == "aprobada"]
    aprobadas.sort(key=lambda lec: lec.fecha, reverse=True)
    return [lec.texto for lec in aprobadas[: max(0, tope)]]


def bloque_prompt(textos: Sequence[str]) -> str:
    """Bloque para pegar al FINAL del mensaje de usuario (parte variable), o "" si no hay lecciones.

    No se pone en el `system` para no romper el caché por prefijo de Groq.
    """
    if not textos:
        return ""
    puntos = "\n".join(f"- {t}" for t in textos)
    return (
        "\nLecciones de decisiones anteriores de una persona (evitá repetir estos errores, "
        "sin dejar de cumplir todo lo anterior):\n" + puntos
    )


def _clave(lec: Leccion) -> tuple[str, str]:
    """Identidad de una lección a efectos de decidir: agente + texto normalizado."""
    return (lec.agente, _norm(lec.texto))


@dataclass(frozen=True)
class EstadoLecciones:
    """Foto para la pantalla de revisión: candidatas sin decidir, aprobadas y descartadas."""

    pendientes: list[Leccion]  # candidatas destiladas que todavía no se decidieron
    aprobadas: list[Leccion]  # estado "aprobada" (las que viajan al prompt)
    descartadas: list[Leccion]  # estado "descartada" (no vuelven a aparecer)


def reconciliar(
    registros: Iterable[Mapping[str, Any]], guardadas: Sequence[Leccion],
    metricas: Iterable[Mapping[str, Any]] = (),
) -> EstadoLecciones:
    """Cruza las candidatas (de los rechazos y, M3.6, de los problemas en `metricas`) con lo ya decidido.

    Una candidata que ya se decidió (aprobó o descartó) no vuelve a «pendientes». Así la pantalla
    de revisión solo muestra lo nuevo, más lo aprobado (para poder revocarlo).
    """
    decididas = {_clave(lec) for lec in guardadas}
    pendientes: list[Leccion] = []
    # Primero las de problemas repetidos (más evidencia), después las de rechazos sueltos (M3.6b).
    for c in [*candidatas_de_problemas(metricas), *candidatas(registros)]:
        if _clave(c) not in decididas:
            decididas.add(_clave(c))  # sin repetir si un rechazo y un problema proponen lo mismo
            pendientes.append(c)
    aprobadas = [lec for lec in guardadas if lec.estado == "aprobada"]
    descartadas = [lec for lec in guardadas if lec.estado == "descartada"]
    return EstadoLecciones(pendientes, aprobadas, descartadas)


class CupoLleno(Exception):
    """Se intentó aprobar una lección cuando el agente ya llegó al tope de aprobadas."""


def decidir(guardadas: Sequence[Leccion], leccion: Leccion, nuevo_estado: str, tope: int) -> list[Leccion]:
    """Devuelve la lista nueva de lecciones guardadas tras decidir una (idempotente por clave).

    - "aprobada"/"descartada": reemplaza cualquier decisión previa de esa misma lección.
    - "candidata": borra la decisión (vuelve a aparecer como pendiente si el rechazo sigue en el jsonl).
    - Aprobar con el agente en el tope levanta `CupoLleno`: primero hay que descartar alguna.
    """
    if nuevo_estado not in ESTADOS:
        raise ValueError(f"Estado inválido: {nuevo_estado!r} (uno de {', '.join(ESTADOS)}).")
    clave = _clave(leccion)
    otras = [lec for lec in guardadas if _clave(lec) != clave]
    if nuevo_estado == "candidata":
        return otras  # revocar: se quita del store
    if nuevo_estado == "aprobada":
        ya = sum(1 for lec in otras if lec.agente == leccion.agente and lec.estado == "aprobada")
        if ya >= max(0, tope):
            raise CupoLleno(f"El agente «{leccion.agente}» ya tiene {ya} lecciones aprobadas (tope {tope}).")
    return [*otras, replace(leccion, estado=nuevo_estado)]


def bloques_por_agente(ruta: Path, tope: int, visible: Callable[[str], bool] | None = None) -> dict[str, str]:
    """Bloque de prompt por agente, listo para pegar al final del user; "" si el agente no tiene aprobadas.

    Lee una vez el archivo; si no existe o no hay lecciones aprobadas, todos los bloques quedan vacíos
    y el prompt no cambia (ni el caché). Pensado para llamarse una vez por run en el orquestador.
    """
    try:
        guardadas = cargar(ruta)
    except AlmacenError as exc:  # sin la nube el run sale igual, solo que sin lecciones
        logging.getLogger(__name__).warning("El run sigue sin lecciones: %s", exc)
        guardadas = []
    lecs = [l for l in guardadas if visible is None or visible(l.dueno)]  # SD1c-2: solo las del dueño del run
    return {agente: bloque_prompt(aprobadas_de(lecs, agente, tope)) for agente in AGENTES}


def cargar(ruta: Path) -> list[Leccion]:
    """Lee `lecciones.json` (una lista JSON, en disco o en la nube); [] si no existe. Ignora entradas malformadas."""
    if config.ALMACEN == "oci":
        crudo = crear_almacen().leer(CLAVE_NUBE)
        if crudo is None:
            return []
        datos = json.loads(crudo)
    elif not ruta.is_file():
        return []
    else:
        datos = json.loads(ruta.read_text(encoding="utf-8"))
    salida: list[Leccion] = []
    for d in datos if isinstance(datos, list) else []:
        if not isinstance(d, Mapping) or d.get("agente") not in AGENTES:
            continue
        salida.append(
            Leccion(
                agente=d["agente"],
                texto=str(d.get("texto") or ""),
                origen=str(d.get("origen") or ""),
                fecha=str(d.get("fecha") or ""),
                estado=d["estado"] if d.get("estado") in ESTADOS else "candidata",
                evidencia=str(d.get("evidencia") or ""),
                dueno=str(d.get("dueno") or "local"),
            )
        )
    return salida


def guardar(ruta: Path, lecciones: Sequence[Leccion]) -> None:
    """Reescribe `lecciones.json` con la lista completa (crea la carpeta si falta)."""
    texto = json.dumps([asdict(lec) for lec in lecciones], ensure_ascii=False, indent=2) + "\n"
    if config.ALMACEN == "oci":
        crear_almacen().guardar(CLAVE_NUBE, texto.encode("utf-8"), "application/json")
        return
    ruta.parent.mkdir(parents=True, exist_ok=True)
    ruta.write_text(texto, encoding="utf-8")


def borrar_de(ruta: Path, dueno: str) -> None:
    """Quita las lecciones que decidió un usuario (elimina su cuenta). Las de los demás no se tocan."""
    todas = cargar(ruta)
    quedan = [lec for lec in todas if lec.dueno != dueno]
    if len(quedan) < len(todas):
        guardar(ruta, quedan)
