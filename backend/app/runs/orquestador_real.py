"""Orquestador real (paso 2): estratega → redactor → director de arte → ciclo de corrección → sello.

Una corutina por ejecución que emite los eventos al buffer de su `Ejecucion`. El orquestador de
relleno (`orquestador.py`) no se toca. Orden de emisión:

  1. run_iniciada (verificacion "verificada") y fuente_indexada (huella de la fuente exacta).
  2. brief_emitido (estratega) y plantilla_elegida (ya resuelta en `resolucion`, sin LLM).
  3. texto_propuesto por campo, slide por slide y EN SECUENCIA (así se reutiliza el caché de Groq).
  4. colocar_fondo y escribir_texto de todo el carrusel (director de arte, determinista).
  5. Ciclo de corrección: el ciclo emite verificacion_fidelidad, hallazgo_abierto y hallazgo_corregido.
     Cuando el redactor reescribe un slide, aquí se emite texto_propuesto con `causa` igual al seq
     del hallazgo y se vuelven a emitir los escribir_texto de ESE slide (sin repetir el fondo).
  6. aprobacion_solicitada (8F): estado de la revisión, hallazgos abiertos y sello. Se emite SIEMPRE,
     justo antes del cierre. Todavía no existe el endpoint de aprobación humana, así que el run no
     espera: termina solo con run_finalizada (la espera real, HITL, queda para una fase posterior).
  7. run_finalizada: estado final, referencia al fact ledger y sello. El sello lo calcula el código
     a partir de las verificaciones VIGENTES, nunca el LLM. Atribución, licencia y sello los dibuja
     el lienzo como campos calculados: aquí no se escriben con escribir_texto.

Errores: AgenteError y LLMError cortan la ejecución con su mensaje visible (`run_error`); un evento
inválido ya deja la ejecución FALLIDA con los motivos; la cancelación avisa y se propaga.
Tope global (8F): si el run dura más de `RUN_TIMEOUT_SEG`, se corta con un `run_error` de tiempo máximo.

Medición de tiempos (tanda 10A, solo observa; no cambia el flujo ni los eventos):
- `_Medidor` cronometra cada etapa (estratega, cada slide del redactor, director de arte, cada
  pasada del revisor y del corrector) y, si el cliente LLM expone `metricas()`, atribuye a cada etapa
  sus peticiones a Groq, la espera por cupo y los tokens.
- Al terminar el run (también si falló o venció el tope) se escribe un resumen en el log INFO. Si el
  tope global cortó el run, la etapa que estaba en curso aparece marcada como INTERRUMPIDA: ahí está
  el cuello de botella.
"""

import asyncio
import copy
import contextlib
import logging
import re
import time
from collections.abc import Callable, Iterator
from dataclasses import dataclass, replace
from typing import Any

from app import config
from app.agentes.adaptadores_ciclo import CorrectorCarrusel, EstadoCarrusel, RevisorCarrusel
from app.agentes.ciclo_correccion import ejecutar_ciclo as _ejecutar_ciclo
from app.runs.reverificacion import Reverificacion, reconstruir_abiertos
from app.runs.reverificar_poster import reverificador_poster
from app.agentes.cliente_llm import ClienteLLM, LLMError
from app.agentes.comun import AgenteError
from app.agentes.director_arte import componer_carrusel as _componer_carrusel
from app.agentes.director_arte import componer_slide as _componer_slide
from app.agentes.director_poster import dirigir_poster as _dirigir_poster
from app.agentes.director_reel import dirigir_reel as _dirigir_reel
from app.video.reel_auto import marca_reel, publicacion_de
from app.agentes.estratega import brief_con_cierre
from app.agentes.estratega import generar_brief as _generar_brief
from app.agentes.foto_de_fuente import huecos_de_ficha
from app.agentes.fotos_propias import preparar_fotos_propias
from app.fuentes.fotos import carpeta_fotos
from app.agentes.lecciones import bloques_por_agente
from app.cuentas import carpeta_fuentes_de, visible_para
from app.agentes.foto_de_fuente import preparar_fotos as _preparar_fotos
from app.agentes.foto_de_fuente import reasignar_por_tema as _reasignar_fotos
from app.agentes.critico_visual import criticar_fotos_real as _criticar_fotos, preferidas_de
from app.agentes.redactor import TextoSlide, bloque_cierre, bloque_evitar, slide_de_cierre
from app.agentes.redactor import redactar_lote as _redactar_lote
from app.agentes.redactor import redactar_slide as _redactar_slide
from app.agentes.revisor_codigo import con_ids as _con_ids
from app.agentes.revisor_codigo import terminos_a_evitar
from app.agentes.revisor_codigo import revisar_codigo as _revisar_codigo
from app.agentes.revisor_fidelidad import revisar_fidelidad as _revisar_fidelidad
from app.fuentes.cargador_fuente import FuenteCargada, FuenteError, cargar_fuente
from app.moldes import (
    disponibles, elegir as elegir_moldes, ficha_con_moldes, guia_estratega, motivo_no_sirve, payload_moldes)
from app.runs.persistencia import OLVIDADOS
from app.runs.reanudacion import brief_desde, huella_indexada, material_de, textos_del_redactor
from app.runs.metricas import armar_metricas, guardar_metricas
from app.runs.rechazos import armar_registro, guardar_rechazo
from app.runs.semaforo import informe
from app.runs.aprobacion import Rechazo
from app.runs.registro import Ejecucion, EventoInvalido
from app.runs.sello import calcular_sello, decidir_estado_final, hallazgos_abiertos, referencia_fact_ledger, verificaciones_vigentes
from app.variantes import (
    Composicion, Efecto, Variante, con_mascota, con_tamano_letra, elegir_composicion, elegir_efecto, elegir_variante, ficha_con_tamano, ficha_con_variante, payload_con_variante, pedida,
)

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Agentes:
    """Las piezas que usa el orquestador. Por defecto son las reales; las pruebas pasan falsas."""

    generar_brief: Callable[..., Any] = _generar_brief
    redactar: Callable[..., Any] = _redactar_slide
    redactar_lote: Callable[..., Any] = _redactar_lote  # CR1: corrección en lote
    revisar_codigo: Callable[..., Any] = _revisar_codigo
    revisar_fidelidad: Callable[..., Any] = _revisar_fidelidad
    con_ids: Callable[..., Any] = _con_ids
    componer_carrusel: Callable[..., Any] = _componer_carrusel
    componer_slide: Callable[..., Any] = _componer_slide
    preparar_fotos: Callable[..., Any] = _preparar_fotos
    reasignar_fotos: Callable[..., Any] = _reasignar_fotos
    criticar_fotos: Callable[..., Any] = _criticar_fotos
    dirigir_poster: Callable[..., Any] = _dirigir_poster  # RM1-d4: el Director creativo del póster
    dirigir_reel: Callable[..., Any] = _dirigir_reel  # PO1-c5 (c5-8a): el Director del Reel solo
    dormir: Callable[..., Any] = asyncio.sleep  # inyectable: las pruebas no esperan de verdad
    ciclo: Callable[..., Any] = _ejecutar_ciclo


# ---------------------------------------------------------------------------
# Medición de tiempos por etapa (tanda 10A)
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class _Etapa:
    """Resultado de cronometrar una etapa del run."""

    nombre: str
    seg: float  # duración de la etapa (reloj de pared)
    ok: bool  # False si la etapa terminó por excepción o cancelación (por ejemplo el tope global)
    llamadas: int  # peticiones a Groq hechas durante la etapa (0 si el cliente no mide)
    espera_cupo_seg: float  # segundos dormidos esperando cupo del limitador durante la etapa
    tokens: int  # tokens consumidos durante la etapa
    respaldo: int = 0  # respuestas del modelo de respaldo durante la etapa
    cortes_diarios: int = 0  # 429 por el límite diario de Groq durante la etapa
    tokens_cache: int = 0  # tokens de entrada servidos desde el caché de Groq (no cuentan para su TPM)


class _Medidor:
    """Cronometra las etapas de UN run y arma el resumen final para el log.

    Medir nunca debe romper un run: cualquier fallo al leer las métricas del cliente se ignora.
    `reloj` se inyecta en las pruebas.
    """

    def __init__(self, run_id: str, cliente: Any, reloj: Callable[[], float] = time.monotonic):
        self.run_id = run_id
        self.cliente = cliente
        self.reloj = reloj
        self.etapas: list[_Etapa] = []  # etapas terminadas, en orden de cierre
        self._etapas_creacion: int | None = None  # CR4-1: cuántas etapas hubo hasta pedir la aprobación
        self._inicio = reloj()  # instante en que empezó el run (para el total)
        self._modelos_inicio = self._foto_modelos()  # M6: contadores por modelo al empezar el run
        # Contador propio del run: con runs simultáneos, los contadores globales del cliente se mezclarían.
        abrir = getattr(cliente, "abrir_medicion_run", None)
        self._por_run = callable(abrir)
        if self._por_run:
            try:
                abrir()
            except Exception:  # noqa: BLE001 - medir no puede tumbar el run
                self._por_run = False

    def _foto(self) -> dict:
        """Foto de los contadores del cliente LLM; vacía si el cliente no tiene `metricas()` o falla.

        Si el cliente lleva la cuenta por run (`metricas_run`), se usa esa: no incluye a los otros runs.
        """
        leer = getattr(self.cliente, "metricas_run" if self._por_run else "metricas", None)
        # Los clientes falsos de las pruebas no miden: sin `metricas()` no hay nada que atribuir.
        if not callable(leer):
            return {}
        try:
            return dict(leer() or {})
        except Exception:  # noqa: BLE001 - medir no puede tumbar el run
            return {}

    def _foto_modelos(self) -> dict[str, dict]:
        """Contadores por modelo del cliente (M6); vacía si el cliente no los expone o falla."""
        leer = getattr(self.cliente, "metricas_modelos", None)
        if not callable(leer):
            return {}
        try:
            return {m: dict(c) for m, c in leer().items()}
        except Exception:  # noqa: BLE001 - medir no puede tumbar el run
            return {}

    def modelos(self) -> dict[str, dict]:
        """Desempeño por modelo durante ESTE run: diferencia de contadores, sin modelos que no se usaron."""
        modelos: dict[str, dict] = {}
        for m, despues in self._foto_modelos().items():
            antes = self._modelos_inicio.get(m, {})
            dif = {k: round(v - antes.get(k, 0), 2) for k, v in despues.items()}
            # Un modelo sin respuestas ni fallas en este run no aporta nada.
            if any(v for k, v in dif.items() if k != "seg_ok"):
                modelos[m] = dif
        return modelos

    @contextlib.contextmanager
    def etapa(self, nombre: str) -> Iterator[None]:
        """Cronometra el bloque `with`. Registra la etapa aunque el bloque falle o se cancele."""
        antes = self._foto()
        t0 = self.reloj()
        ok = False  # solo pasa a True si el bloque terminó sin excepción
        try:
            yield
            ok = True
        finally:
            despues = self._foto()
            self.etapas.append(
                _Etapa(
                    nombre=nombre,
                    seg=self.reloj() - t0,
                    ok=ok,
                    # Diferencia de los contadores acumulados: lo que consumió ESTA etapa.
                    llamadas=int(despues.get("llamadas_red", 0) - antes.get("llamadas_red", 0)),
                    espera_cupo_seg=float(despues.get("espera_cupo_seg", 0.0) - antes.get("espera_cupo_seg", 0.0)),
                    tokens=int(despues.get("tokens", 0) - antes.get("tokens", 0)),
                    respaldo=int(despues.get("respaldo", 0) - antes.get("respaldo", 0)),
                    cortes_diarios=int(despues.get("cortes_diarios", 0) - antes.get("cortes_diarios", 0)),
                    tokens_cache=int(despues.get("tokens_cache", 0) - antes.get("tokens_cache", 0)),
                )
            )

    def resumen(self) -> str:
        """Texto multilínea con el tiempo total y una línea por etapa."""
        lineas = [f"Resumen de tiempos del run {self.run_id}: total {self.reloj() - self._inicio:.1f} s"]
        # Una línea por etapa, en el orden en que terminaron.
        for e in self.etapas:
            marca = "" if e.ok else "  <-- INTERRUMPIDA"
            lineas.append(
                f"  {e.nombre:<22} {e.seg:7.1f} s  llamadas={e.llamadas}  "
                f"cupo={e.espera_cupo_seg:.1f} s  tokens={e.tokens}{marca}"
            )
        return "\n".join(lineas)

    def transcurrido(self) -> float:
        """Segundos desde que empezó el run."""
        return self.reloj() - self._inicio

    def cerrar_creacion(self) -> None:
        """Marca el fin de la creación (CR4-1): lo que se mida después son re-verificaciones a pedido."""
        self._etapas_creacion = len(self.etapas)

    @staticmethod
    def _gasto(etapas: list[_Etapa]) -> dict:
        """Tokens, llamadas y espera de un tramo del run; `revisor` es la parte que gastó el revisor."""
        def sumar(lista: list[_Etapa]) -> dict:
            return {"tokens": sum(e.tokens for e in lista), "llamadas": sum(e.llamadas for e in lista),
                    "espera_cupo_seg": round(sum(e.espera_cupo_seg for e in lista), 1)}
        return {**sumar(etapas), "revisor": sumar([e for e in etapas if re.fullmatch(r"revisor_\d+", e.nombre)])}

    def operativa(self, hasta_aprobacion_seg: float | None) -> dict:
        """Métricas operativas para guardar (M2.3a): totales y etapas agrupadas por tipo.

        `redactor_slide_3` y `revisor_2` cuentan como «redactor» y «revisor»: el dashboard compara tipos de etapa
        entre runs, no la llamada número N. `hasta_aprobacion_seg` excluye la espera de la persona.
        """
        grupos: dict[str, dict] = {}
        for e in self.etapas:
            g = grupos.setdefault(re.sub(r"(_slide)?_\d+$", "", e.nombre),
                                  {"seg": 0.0, "tokens": 0, "tokens_cache": 0, "llamadas": 0,
                                   "espera_cupo_seg": 0.0, "respaldo": 0})
            g["seg"] += e.seg
            g["tokens"] += e.tokens
            g["tokens_cache"] += e.tokens_cache
            g["llamadas"] += e.llamadas
            g["espera_cupo_seg"] += e.espera_cupo_seg
            g["respaldo"] += e.respaldo
            # La primera revisión aparte: el resto del revisor (y todo el corrector) es costo de las correcciones.
            if e.nombre == "revisor_1":
                g["tokens_primera"] = e.tokens
        for g in grupos.values():
            g["seg"], g["espera_cupo_seg"] = round(g["seg"], 1), round(g["espera_cupo_seg"], 1)
        return {
            "hasta_aprobacion_seg": None if hasta_aprobacion_seg is None else round(hasta_aprobacion_seg, 1),
            "tokens": sum(g["tokens"] for g in grupos.values()),
            # Parte de `tokens` que Groq sirvió desde su caché (mide si el orden fijo→variable de los prompts rinde).
            "tokens_cache": sum(g["tokens_cache"] for g in grupos.values()),
            "llamadas": sum(g["llamadas"] for g in grupos.values()),
            "espera_cupo_seg": round(sum(g["espera_cupo_seg"] for g in grupos.values()), 1),
            # Cuántas respuestas dio el modelo de respaldo y si Groq cortó por el límite del día (señal de parar).
            "respaldo": sum(g["respaldo"] for g in grupos.values()),
            "cortes_diarios": sum(e.cortes_diarios for e in self.etapas),
            "etapas": grupos,
            # CR4-1: crear la pieza y re-verificarla a pedido, por separado (sumados no se ve qué mejoró).
            "creacion": self._gasto(self.etapas[:self._etapas_creacion]),
            "reverificacion": self._gasto([] if self._etapas_creacion is None else self.etapas[self._etapas_creacion:]),
            # M6: por modelo, respuestas buenas, fallas por causa (429, 5xx, timeout, otra) y segundos.
            "modelos": self.modelos(),
        }


def _payload_run_iniciada(ejecucion: Ejecucion) -> dict:
    """Payload de run_iniciada: resumen de la entrada y datos de atribución de la fuente."""
    entrada = ejecucion.entrada
    fuente = entrada["fuente"]
    publicacion = publicacion_de(entrada)
    return {
        "entrada_ref": ejecucion.run_id,  # la entrada vive en memoria: su identificador es el run_id
        "plataforma": entrada["destino"]["red"],
        "idioma_salida": fuente["idioma_salida"],
        "num_slides": ejecucion.resolucion.num_slides,
        "verificacion": "verificada",  # la fuente se cargó, se indexó y tiene huella sha256
        "fuente": {"tipo": fuente["tipo"], "atribucion": fuente["atribucion"], "licencia": fuente["licencia"]},
        **({"publicacion": publicacion} if publicacion else {}),
        **marca_reel(entrada),  # PO1-c5: la interfaz nombra la pieza («Reel aprobado», «Aprobar y hacer el Reel»)
        **({"marca": ejecucion.marca} if ejecucion.marca else {}),
    }


def _payload_fuente_indexada(fuente: FuenteCargada) -> dict:
    """Payload de fuente_indexada: datos mínimos de la indexación (nunca el texto de la fuente)."""
    return {
        "num_fragmentos": len(fuente.fragmentos),
        "num_caracteres": fuente.caracteres,
        "sha256": fuente.sha256,
    }


def _payload_plantilla(
    resolucion: Any, variante: Variante | None = None, composicion: Composicion | None = None,
    efecto: Efecto | None = None, moldes: dict[int, str] | None = None, diseno: dict | None = None,
) -> dict:
    """Payload de plantilla_elegida con lo ya resuelto (el director de arte aún no elige con LLM)."""
    fijo = resolucion.modo_plantilla == "fijo"
    return con_tamano_letra(con_mascota(payload_con_variante({
        "plantilla_id": resolucion.plantilla_id,
        "modo": resolucion.modo_plantilla,
        "motivo": (
            "Se respetó la plantilla fijada por el usuario"
            if fijo
            else "Plantilla compatible del catálogo (resolución determinista, sin LLM)"
        ),
        "confianza": 1.0,
        **payload_moldes(moldes or {}),
    }, variante, composicion, efecto), diseno), diseno)


def _con_slide_original(ficha: dict, plantilla: dict, numero: int) -> dict:
    """La ficha del run con el slide `numero` otra vez como en la plantilla (deja su molde)."""
    original = next(s for s in plantilla["slides"] if s["numero"] == numero)
    return {**ficha, "slides": [original if s["numero"] == numero else s for s in ficha["slides"]]}


def _slides_con_foto_propia(entrada: dict, ficha: dict) -> set[int]:
    """Slides que ya tienen foto elegida por la persona (por `slide` o por `rol`): ahí no va un molde. Las que no dicen
    lugar se reparten entre todos los huecos, así que con una sola de esas no queda ninguno libre."""
    imagenes = entrada.get("recursos", {}).get("imagenes", [])
    huecos = huecos_de_ficha(ficha)
    if any(i.get("slide") is None and i.get("rol") is None for i in imagenes):
        return {h.slide for h in huecos}
    por_rol = {h.campo: h.slide for h in huecos}
    return {s for i in imagenes if (s := i.get("slide") or por_rol.get(i.get("rol"))) is not None}


async def _emitir_textos_propuestos(ejecucion: Ejecucion, texto: TextoSlide, causa: int | None = None) -> None:
    """Emite un texto_propuesto por cada campo que redactó el redactor para ese slide."""
    # Un evento por campo, en el orden en que llegó la redacción.
    for campo, valor in texto.campos.items():
        payload = {"campo": campo, "texto": valor}
        if causa is not None and texto.arreglo:  # escalera, tanda 2: cómo se arregló (solo en correcciones)
            payload["arreglo"] = texto.arreglo
        await ejecucion.emitir(
            agente="redactor", tipo="texto_propuesto", slide=texto.numero, causa=causa, payload=payload,
        )


async def _emitir_arte(
    ejecucion: Ejecucion, eventos: list, solo_texto: bool = False, sin_foto: dict[int, dict] | None = None,
    dormir: Callable[[float], Any] | None = None,
) -> None:
    """Emite los EventoArte del director de arte; con `solo_texto` se omite el fondo (reescrituras).

    `sin_foto` (F5b): {slide: disposición} de los slides que quedaron sin foto; viaja en su `colocar_fondo`.
    `dormir`: si llega, pausa ARTE_PAUSA_SEG al pasar a otro slide, para que se lea la burbuja de Tipografía.
    """
    slide_previo = None
    for evento in eventos:  # el director de arte ya los entrega en orden
        # En una reescritura el fondo no cambia: solo se vuelven a escribir los textos.
        if solo_texto and evento.tipo != "escribir_texto":
            continue
        if dormir and config.ARTE_PAUSA_SEG > 0 and slide_previo is not None and evento.slide != slide_previo:
            await dormir(config.ARTE_PAUSA_SEG)
        slide_previo = evento.slide
        payload = evento.payload
        if evento.tipo == "colocar_fondo" and sin_foto and evento.slide in sin_foto:
            payload = {**payload, "disposicion": sin_foto[evento.slide]}
        await ejecucion.emitir(agente=evento.agente, tipo=evento.tipo, payload=payload, slide=evento.slide)


def disposiciones_sin_foto(ficha: dict, fotos: dict) -> dict[int, dict]:
    """F5b · {slide: disposición «sin_foto»} de los huecos que se quedaron sin foto y cuya ficha la declara.

    Sin ella, el slide sin foto dejaba un hueco vacío abajo (run_c1eea251, slides 3 y 4).
    """
    salida: dict[int, dict] = {}
    for s in ficha["slides"]:
        for c in s.get("campos", []):
            campo = c["nombre"].strip("{}")
            if c.get("tipo") != "imagen" or campo in fotos or not c.get("sin_foto"):
                continue
            elementos = [
                {"campo": e["campo"].strip("{}"), "y": e["y"], "alto": e["alto"],
                 **({"lineas_max": e["lineas_max"]} if "lineas_max" in e else {})}
                for e in c["sin_foto"]["elementos"]
            ]
            salida[s["numero"]] = {"id": "sin_foto", "elementos": elementos}
    return salida


def _licencia_de_fotos(ejecucion: Ejecucion) -> str:
    """El permiso de fotos: el del run (`fuente.licencia_fotos`) o, si no viene, el global `FOTOS_LICENCIA`. "" = sin fotos."""
    licencia = (ejecucion.entrada.get("fuente", {}).get("licencia_fotos") or config.FOTOS_LICENCIA or "").strip()
    if licencia and not 2 <= len(licencia) <= 120:  # el contrato exige de 2 a 120 caracteres: no se arriesga un evento inválido
        log.warning("La licencia de las fotos debe tener entre 2 y 120 caracteres; no se colocan fotos")
        return ""
    return licencia


def _fotos_propias(ejecucion: Ejecucion) -> dict:
    """SD1f-5 · Las fotos de `recursos.imagenes`, recortadas a su hueco. Nunca tumba el run: ante una falla, sin ellas."""
    imagenes = ejecucion.entrada.get("recursos", {}).get("imagenes", [])
    if not imagenes:
        return {}
    try:
        carpeta = carpeta_fotos(carpeta_fuentes_de(ejecucion.dueno))
        return preparar_fotos_propias(imagenes, huecos_de_ficha(ejecucion.resolucion.ficha), carpeta)
    except Exception as exc:
        log.warning("No se pudieron preparar las fotos propias (%s): %s", type(exc).__name__, exc)
        return {}


async def _preparar_fotos(
    ejecucion: Ejecucion, fuente: FuenteCargada, agentes: Agentes, brief: Any = None, ocupados: frozenset = frozenset(),
) -> dict:
    """F3 · Elige las fotos (y la disposición de cada slide) ANTES de redactar: así el redactor ya escribe con los
    límites de texto de la disposición elegida. Opcional y nunca tumba el run: sin permiso, sin huecos, sin fotos que
    sirvan o ante cualquier falla local, devuelve {} y el carrusel sale solo con texto. Sin permiso ni siquiera recorta.
    """
    if not _licencia_de_fotos(ejecucion):
        return {}
    huecos = [h for h in huecos_de_ficha(ejecucion.resolucion.ficha) if h.campo not in ocupados]  # SD1f-5
    if not huecos:
        return {}
    try:
        # F4: de qué páginas sale el texto de cada slide (según el estratega), para preferir la foto de esa página.
        por_slide = getattr(brief, "fragmentos_por_slide", None) or {}
        paginas = {n: fuente.paginas_de_fragmentos(indices) for n, indices in por_slide.items()}
        carpeta = await asyncio.to_thread(carpeta_fuentes_de, ejecucion.dueno)  # SD1c-3
        return await agentes.preparar_fotos(fuente, huecos, carpeta=carpeta,
                                            paginas_por_slide={n: p for n, p in paginas.items() if p})
    except Exception as exc:  # las fotos son opcionales: se registra y se sigue sin ellas
        log.warning("No se pudieron preparar las fotos de la fuente (%s): %s", type(exc).__name__, exc)
        return {}


async def _criticar(fotos: Any, textos: dict, agentes: Agentes, medidor: Any, dueno: str | None = None) -> list:
    """F4 tanda 2 · El crítico visual elige la foto de cada slide mirándolas. Opcional y nunca tumba el run: apagado
    (CRITICO_VISUAL=0), sin fotos o ante cualquier falla devuelve [] y quedan las fotos del reparto por código."""
    if not config.CRITICO_VISUAL or not fotos:
        return []
    textos_slide = {n: " ".join(str(v) for v in t.campos.values() if v) for n, t in textos.items()}
    try:
        with medidor.etapa("critico_visual"):
            # Una `Criticas` (lista con `descartadas`); con el dueño, recuerda las fotos que ya hizo describir.
            return await agentes.criticar_fotos(fotos, textos_slide, dueno=dueno)
    except Exception as exc:
        log.warning("Crítico visual: falló (%s): %s; quedan las fotos del reparto por código", type(exc).__name__, exc)
        return []


def criticas_aplicadas(fotos: Any, criticas: list) -> list:
    """Las propuestas del crítico que de verdad quedaron: la foto final del slide es una de las que propuso (como
    las fotos de un slide no se repiten en su lista, queda a lo sumo una por slide). Si el reparto puso otra, no cuenta."""
    huecos = getattr(fotos, "huecos", None) or []
    opciones = getattr(fotos, "opciones", None) or {}
    quedaron = []
    for c in criticas:
        for n, hueco in enumerate(huecos):
            opcion = opciones.get((n, c.sha))
            if hueco.slide == c.slide and opcion is not None and fotos.get(hueco.campo) is opcion[2]:
                quedaron.append(c)
                break
    return quedaron


async def _emitir_critica(ejecucion: Ejecucion, c: Any) -> None:
    """El evento `critica_visual` de un slide cuya foto eligió el crítico (el lienzo muestra qué vio y por qué)."""
    await ejecucion.emitir(
        agente="critico_visual", tipo="critica_visual", slide=c.slide,
        payload={"pagina": c.pagina, "descripcion": c.descripcion, "motivo": c.motivo, "modelo": c.modelo},
    )


def _disposicion_de(ficha: dict, slide: int, campo: str, id_: str) -> dict | None:
    """La disposición `id_` declarada en el campo de imagen de la ficha, o None (la base no se declara)."""
    for s in ficha["slides"]:
        if s["numero"] != slide:
            continue
        for c in s.get("campos", []):
            if c["nombre"].strip("{}") == campo:
                return next((d for d in c.get("disposiciones", []) if d["id"] == id_), None)
    return None


def ficha_con_disposiciones(ficha: dict, huecos: list, fotos: dict) -> dict:
    """F3 · Copia de la ficha con los límites de texto (y el tamaño del hueco) de la disposición elegida en cada slide.

    El redactor, el revisor y el corrector leen esta ficha: el texto se escribe y se juzga contra el espacio que de
    verdad le queda. Los slides sin foto, o con la disposición base, quedan como en la plantilla.
    """
    nueva = copy.deepcopy(ficha)
    for hueco in huecos:
        foto = fotos.get(hueco.campo)
        if foto is None or foto.disposicion == "base":
            continue
        disposicion = _disposicion_de(ficha, hueco.slide, hueco.campo, foto.disposicion)
        if disposicion is None:
            continue
        slide = next(s for s in nueva["slides"] if s["numero"] == hueco.slide)
        por_nombre = {c["nombre"]: c for c in slide.get("campos", [])}
        for elemento in disposicion["elementos"]:
            c = por_nombre.get(elemento["campo"])
            if c is None:
                continue
            for clave in ("lineas_max", "longitud_max"):
                if clave in elemento:
                    c[clave] = elemento[clave]
        imagen = por_nombre.get("{{" + hueco.campo + "}}")
        if imagen is not None and "hueco" in imagen:
            imagen["hueco"] = {**imagen["hueco"], **disposicion["hueco"]}
    return nueva


def _payload_disposicion(ficha: dict, slide: int, campo: str, id_: str) -> dict | None:
    """Lo que el lienzo necesita para mover los elementos del slide (campo sin llaves, y, alto, líneas)."""
    disposicion = _disposicion_de(ficha, slide, campo, id_)
    if disposicion is None:
        return None
    elementos = []
    for e in disposicion["elementos"]:
        item = {"campo": e["campo"].strip("{}"), "y": e["y"], "alto": e["alto"]}
        if "lineas_max" in e:
            item["lineas_max"] = e["lineas_max"]
        elementos.append(item)
    return {"id": id_, "elementos": elementos}


# F4: se suma al texto alternativo cuando la foto sale de la página que cita el slide. Lo lee también la burbuja del
# director de arte en el lienzo («…donde está su tema»), sin cambiar el contrato.
SUFIJO_FOTO_TEMA = ", junto al texto que cita este slide"


async def _colocar_fotos(
    ejecucion: Ejecucion, fotos: dict, agentes: Agentes, ficha_plantilla: dict,
    paginas_citadas: dict[int, set[int]] | None = None, criticas: list | None = None,
) -> None:
    """Coloca las fotos ya elegidas, una por hueco y en orden de slide, con la disposición de cada slide (F3).

    F4 tanda 4: si el crítico eligió la foto del slide (`criticas`, ya filtradas con `criticas_aplicadas`), su
    `critica_visual` sale justo antes de colocarla, con `CRITICO_PAUSA_SEG` para que su burbuja se lea."""
    por_slide = {c.slide: c for c in criticas or []}
    licencia_pdf = _licencia_de_fotos(ejecucion)
    if not fotos:
        return
    colocadas = 0
    for hueco in huecos_de_ficha(ficha_plantilla):  # en orden de slide, así el lienzo las ve colocarse de la primera a la última
        foto = fotos.get(hueco.campo)
        licencia = getattr(foto, "licencia", None) or licencia_pdf  # SD1f-5: la propia trae la suya
        if foto is None or not licencia:
            continue
        if config.FOTOS_PAUSA_SEG > 0:
            await agentes.dormir(config.FOTOS_PAUSA_SEG)  # cada foto con su momento: el lienzo anima de a un evento
        referencia = f"foto-{hueco.slide}"
        try:
            ejecucion.guardar_imagen(referencia, foto.datos, foto.mime)
        except ValueError as exc:  # una imagen que el run no acepta no impide las demás
            log.warning("No se guardó la foto del slide %s: %s", hueco.slide, exc)
            continue
        alternativo = foto.texto_alternativo
        if getattr(foto, "pagina", None) in (paginas_citadas or {}).get(hueco.slide, set()):
            alternativo += SUFIJO_FOTO_TEMA
        payload = {"campo": hueco.campo, "referencia": referencia, "licencia": licencia, "texto_alternativo": alternativo}
        disposicion = None
        if getattr(foto, "disposicion", "base") != "base":
            disposicion = _payload_disposicion(ficha_plantilla, hueco.slide, hueco.campo, foto.disposicion)
        if disposicion:
            payload["disposicion"] = disposicion
        if (critica := por_slide.get(hueco.slide)) is not None:
            await _emitir_critica(ejecucion, critica)
            if config.CRITICO_PAUSA_SEG > 0:
                await agentes.dormir(config.CRITICO_PAUSA_SEG)
        await ejecucion.emitir(agente="director_arte", tipo="colocar_imagen", slide=hueco.slide, payload=payload)
        colocadas += 1
    # También después de la última: el revisor puede responder en menos de lo que dura la escena y la cortaría.
    if colocadas and config.FOTOS_PAUSA_SEG > 0:
        await agentes.dormir(config.FOTOS_PAUSA_SEG)


def _crear_corrector(
    ejecucion: Ejecucion, corrector: CorrectorCarrusel, kit: dict, agentes: Agentes,
) -> Callable[..., Any]:
    """Envuelve al corrector del ciclo para emitir los eventos de cada reescritura.

    Si el corrector no cambió nada devuelve el MISMO estado (el ciclo lo usa para detectar
    "sin cambios") y no se emite nada.
    """
    ficha = ejecucion.resolucion.ficha

    async def corregir(responsable: str | None, slide: int | None, hallazgos: list, estado: EstadoCarrusel):
        """Corrige un grupo de hallazgos y, si el slide cambió, deja constancia en los eventos."""
        nuevo = await corrector(responsable, slide, hallazgos, estado)
        # Sin cambio de estado, o sin slide concreto: no hay nada que emitir.
        if nuevo is estado or slide is None:
            return nuevo
        texto = nuevo.textos.get(slide)
        # Solo se emite si el texto de ese slide es realmente otro.
        if texto is None or texto is estado.textos.get(slide):
            return nuevo
        # `causa` apunta al hallazgo_abierto más grave del grupo (el ciclo los entrega ordenados).
        await _emitir_textos_propuestos(ejecucion, texto, causa=hallazgos[0].seq_abierto)
        slide_ficha = next(s for s in ficha["slides"] if s["numero"] == slide)
        await _emitir_arte(ejecucion, agentes.componer_slide(slide_ficha, kit, texto), solo_texto=True)
        return nuevo

    return corregir


def _medir_llamable(medidor: _Medidor, base: str, llamable: Callable[..., Any]) -> Callable[..., Any]:
    """Envuelve una corutina-llamable del ciclo (revisor o corrector) para cronometrar cada llamada.

    Pasa los argumentos tal cual (`*args, **kwargs`) y devuelve lo mismo que el original, así que
    el ciclo no nota la diferencia. Cada llamada es una etapa con nombre `base_1`, `base_2`, ...
    """
    contador = {"n": 0}  # cuántas veces se llamó (para numerar las etapas)

    async def medida(*args: Any, **kwargs: Any) -> Any:
        """Cronometra una llamada al revisor o al corrector y devuelve su resultado intacto."""
        contador["n"] += 1
        with medidor.etapa(f"{base}_{contador['n']}"):
            return await llamable(*args, **kwargs)

    return medida


async def _sin_correccion(responsable: str | None, slide: int | None, hallazgos: list, estado: Any) -> Any:
    """Corrector nulo: devuelve el MISMO estado. En modo «edición» el ciclo solo revisa (tope de 1 ronda)."""
    return estado


def _reverificador(
    ejecucion: Ejecucion, brief: Any, textos_vigentes: dict[int, TextoSlide], revisor: RevisorCarrusel,
    corrector: CorrectorCarrusel, revisar: Callable[..., Any], corregir: Callable[..., Any], agentes: Agentes,
    anticipar: Callable[..., Any],
) -> Callable[[Reverificacion], Any]:
    """Cómo re-verificar un slide a pedido (A5), sin cerrar el run. `textos_vigentes` es la base y se actualiza con
    cada pedido. Lo usan el cierre normal y el run reanudado después de un reinicio."""

    async def reverificar(pedido: Reverificacion) -> None:
        """Emite los eventos del revisor/corrector para el slide pedido."""
        # Modo «edición»: se aplican los cambios de la persona y se emiten antes de revisar.
        for ed in pedido.ediciones:
            await ejecucion.emitir(
                agente="humano", tipo="editada", slide=ed.slide,
                payload={"campo": ed.campo, "texto_antes": ed.texto_antes, "texto_despues": ed.texto_despues},
            )
            actual = textos_vigentes[ed.slide]
            textos_vigentes[ed.slide] = replace(actual, campos={**actual.campos, ed.campo: ed.texto_despues})
        # «edición»: solo revisar (tope 1, sin corrección). «agente»: ciclo corregir→re-revisar con su tope.
        corregir_aca, tope = (_sin_correccion, 1) if pedido.modo == "edicion" else (corregir, config.REVERIF_RONDAS_AGENTE)
        corrector.reiniciar_escalera()
        revisor.exigir_verificadas = pedido.modo == "agente"  # el agente arregla también las frases sin cita literal
        try:
            res = await agentes.ciclo(
                EstadoCarrusel(dict(textos_vigentes), brief),
                revisar=revisar, corregir=corregir_aca, emitir=ejecucion.emitir,
                max_rondas=tope, abiertos_iniciales=reconstruir_abiertos(ejecucion.eventos),
                alcance_inicial=pedido.alcance,
                # CR4-2: «Corregir todos los rojos» reescribe los slides en lote, como el ciclo del run.
                anticipar=anticipar if pedido.modo == "agente" else None,
            )
        finally:
            revisor.exigir_verificadas = False
        textos_vigentes.update(res.estado.textos)  # las correcciones del agente quedan para el próximo pedido

    return reverificar


@dataclass(frozen=True)
class _Cierre:
    """Lo que `_correr` deja listo para `_finalizar`: el estado, el sello y cómo re-verificar un slide a pedido."""

    estado_final: str
    sello: dict
    # Re-verifica un slide cuando la persona lo pide (A5); None en modo relleno o si no se abrió la espera.
    reverificar: Callable[[Reverificacion], Any] | None = None


def _sello_vigente(ejecucion: Ejecucion, cierre: _Cierre) -> dict:
    """El sello del cierre o, si la persona hizo re-verificar algún slide, el de los textos que quedaron.

    Sin esto, run_1f797106 guardó «9 de 9» cuando el agente ya había reescrito un slide y quedaban 8 frases."""
    if not ejecucion.rondas_reverif:
        return cierre.sello
    return calcular_sello(verificaciones_vigentes(ejecucion.eventos))


async def _correr(
    ejecucion: Ejecucion, fuente: FuenteCargada, cliente: ClienteLLM, kit: dict, agentes: Agentes,
    medidor: _Medidor | None = None, esperar_aprobacion: bool = False,
) -> _Cierre:
    """Todo el flujo de los agentes, de run_iniciada a aprobacion_solicitada (este incluido).

    Con `esperar_aprobacion` abre la espera de la decisión humana ANTES de emitir `aprobacion_solicitada`
    (así nadie decide antes de tiempo). El cierre del run lo hace `_finalizar`, fuera del tope de tiempo de los agentes.
    """
    entrada = ejecucion.entrada
    resolucion = ejecucion.resolucion
    # Sin medidor externo (por ejemplo, una prueba que llama a `_correr` directo) se crea uno local.
    medidor = medidor or _Medidor(ejecucion.run_id, cliente)

    await ejecucion.emitir(agente="sistema", tipo="run_iniciada", payload=_payload_run_iniciada(ejecucion))
    await ejecucion.emitir(agente="sistema", tipo="fuente_indexada", payload=_payload_fuente_indexada(fuente))

    # Lecciones aprobadas (plan A6): se leen una vez y viajan en la parte variable del prompt de cada agente.
    lecciones = await asyncio.to_thread(bloques_por_agente, config.LECCIONES_ARCHIVO, config.LECCIONES_MAX_POR_AGENTE,
                                        visible_para(ejecucion.dueno))  # SD1c-2: las lecciones del dueño del run
    # A6.4: las palabras que la marca evita se avisan antes de escribir (y el revisor en código las controla después).
    lecciones = {**lecciones, "redactor": bloque_evitar(terminos_a_evitar(kit)) + lecciones["redactor"]}

    diseno = entrada.get("diseno") or {}
    efecto = elegir_efecto(resolucion.ficha, ejecucion.run_id, diseno.get("efecto"), config.EFECTO_TEXTO)
    if diseno.get("tamano_letra") == "grande":  # TL2: todos escriben y revisan contra los límites de la letra grande
        resolucion = replace(resolucion, ficha=ficha_con_tamano(resolucion.ficha, "grande", efecto.id if efecto else None))
        ejecucion.resolucion = resolucion
    ficha_plantilla = resolucion.ficha
    # Slides especiales que el estratega puede proponer: los que dejó la persona, menos los lugares con foto suya.
    moldes_posibles = disponibles(ficha_plantilla, diseno.get("moldes"), _slides_con_foto_propia(entrada, ficha_plantilla))

    with medidor.etapa("estratega"):
        brief = await agentes.generar_brief(
            cliente, entrada, resolucion, fuente, lecciones=lecciones["estratega"] + guia_estratega(moldes_posibles))
    await ejecucion.emitir(agente="estratega", tipo="brief_emitido", payload=brief.payload_evento(resolucion))
    brief_fotos = brief  # la foto del cierre sale de las páginas que eligió el estratega, no de las de los otros slides
    brief = brief_con_cierre(brief, slide_de_cierre(resolucion.ficha))
    ejecucion.material = material_de(brief)  # para seguir re-verificando si el servidor se reinicia
    # Los mismos fragmentos que usará el revisor, por si la persona pide una segunda opinión al final.
    ejecucion.material_asesor = {
        n: tuple(fuente.fragmentos[i].texto for i in indices if 0 <= i < len(fuente.fragmentos))
        for n, indices in brief.fragmentos_por_slide.items()
    }
    moldes = elegir_moldes(getattr(brief, "moldes", None) or {}, moldes_posibles,
                           {n: "\n".join(partes) for n, partes in ejecucion.material_asesor.items()})
    variante = elegir_variante(
        resolucion.ficha, ejecucion.run_id, pedida(resolucion.ficha, "variantes", diseno.get("variante"), config.VARIANTE_PLANTILLA))
    composicion = elegir_composicion(
        resolucion.ficha, ejecucion.run_id,
        pedida(resolucion.ficha, "composiciones", diseno.get("composicion"), config.COMPOSICION_PLANTILLA))
    evento_plantilla = await ejecucion.emitir(
        agente="director_arte", tipo="plantilla_elegida",
        payload=_payload_plantilla(resolucion, variante, composicion, efecto, moldes, diseno),
    )
    if moldes:
        resolucion = replace(resolucion, ficha=ficha_con_moldes(ficha_plantilla, moldes))
        ejecucion.resolucion = resolucion

    # F3: las fotos (y la disposición de cada slide) se eligen ANTES de redactar; se colocan después, con el arte.
    ficha_del_run = resolucion.ficha
    with medidor.etapa("fotos"):
        propias = await asyncio.to_thread(_fotos_propias, ejecucion)  # SD1f-5: primero las de la persona; las del PDF llenan lo que queda
        fotos = await _preparar_fotos(ejecucion, fuente, agentes, brief_fotos, frozenset(propias))
    if any(getattr(f, "disposicion", "base") != "base" for f in [*fotos.values(), *propias.values()]):
        resolucion = replace(resolucion, ficha=ficha_con_disposiciones(
            ficha_del_run, huecos_de_ficha(ficha_del_run), {**fotos, **propias}))
        ejecucion.resolucion = resolucion  # revisor, corrector, semáforo y reverificación miden contra el mismo espacio

    # El redactor trabaja los slides EN SECUENCIA para reutilizar el prefijo fijo del prompt (caché de Groq).
    textos: dict[int, TextoSlide] = {}
    for slide in resolucion.ficha["slides"]:
        numero = slide["numero"]
        # Cada slide es su propia etapa: así se ve cuál redacción tarda más o reintenta.
        guia = lecciones["redactor"] + bloque_cierre(resolucion.ficha, {n: t.campos for n, t in textos.items()}, (numero,))
        with medidor.etapa(f"redactor_slide_{numero}"):
            texto, motivo = None, None
            try:
                texto = await agentes.redactar(cliente, entrada, resolucion, fuente, brief, numero, lecciones=guia)
            except AgenteError as exc:
                if numero not in moldes:  # sin molde no hay otra forma de escribirlo: el run se corta, como siempre
                    raise
                motivo = f"el texto no salió ({exc.codigo})"
            if texto is not None and numero in moldes:
                motivo = motivo_no_sirve(slide, texto.campos, "\n".join(ejecucion.material_asesor.get(numero, ())))
            if motivo is not None:  # la fuente no da para el molde: ese slide vuelve al diseño de siempre
                log.info("El slide %s deja el molde «%s»: %s", numero, moldes[numero], motivo)
                moldes = {n: m for n, m in moldes.items() if n != numero}
                corregida = _payload_plantilla(resolucion, variante, composicion, efecto, moldes, diseno)
                corregida["motivo"] = f"El slide {numero} vuelve al diseño de siempre: {motivo}"
                await ejecucion.emitir(agente="director_arte", tipo="plantilla_elegida",
                                       causa=evento_plantilla["seq"], payload=corregida)
                resolucion = replace(resolucion, ficha=_con_slide_original(resolucion.ficha, ficha_plantilla, numero))
                ejecucion.resolucion = resolucion
                texto = await agentes.redactar(cliente, entrada, resolucion, fuente, brief, numero, lecciones=guia)
        textos[numero] = texto
        await _emitir_textos_propuestos(ejecucion, texto)

    # F4: con los textos escritos se sabe de qué páginas habla cada slide (sus citas): cada foto va al slide de su tema.
    paginas_citadas = {
        n: {p for h in t.hechos if (p := fuente.pagina_de(h.inicio)) is not None} for n, t in textos.items()
    }
    fotos = agentes.reasignar_fotos(fotos, paginas_citadas)
    criticas = await _criticar(fotos, textos, agentes, medidor, ejecucion.dueno)
    if criticas or getattr(criticas, "descartadas", ()):
        fotos = agentes.reasignar_fotos(fotos, paginas_citadas, preferidas_de(criticas),
                                        getattr(criticas, "descartadas", ()))
    aplicadas = criticas_aplicadas(fotos, criticas)  # se emiten al colocar cada foto (F4 tanda 4)
    fotos = {**fotos, **propias}  # las propias no pasan por el reparto por tema ni por el crítico: las eligió la persona

    ficha_del_run = ficha_con_moldes(ficha_plantilla, moldes)  # los que quedaron, con las cajas base de la plantilla
    # El director de arte compone todo el carrusel con los textos ya redactados.
    with medidor.etapa("director_arte"):
        # Los fondos de la variante solo importan aquí: las reescrituras posteriores no vuelven a colocar el fondo.
        pintada = replace(resolucion, ficha=ficha_con_variante(resolucion.ficha, variante)) if variante else resolucion
        await _emitir_arte(
            ejecucion, agentes.componer_carrusel(pintada, kit, textos), sin_foto=disposiciones_sin_foto(ficha_del_run, fotos),
            dormir=agentes.dormir,
        )
    await _colocar_fotos(ejecucion, fotos, agentes, ficha_del_run, paginas_citadas, aplicadas)

    # Ciclo de corrección con el revisor real (código + fidelidad) y el corrector envuelto.
    revisor = RevisorCarrusel(
        cliente, resolucion, kit, entrada, fuente,
        revisar_codigo=agentes.revisar_codigo, revisar_fidelidad=agentes.revisar_fidelidad, con_ids=agentes.con_ids,
        lecciones=lecciones["revisor"],
    )
    corrector = CorrectorCarrusel(
        cliente, entrada, resolucion, fuente, redactar=agentes.redactar, lecciones=lecciones["redactor"],
        redactar_en_lote=agentes.redactar_lote, lote_max=config.CORRECCION_LOTE_MAX,  # CR1: corrección en lote
    )
    # Se cronometra cada pasada del revisor y del corrector dentro del ciclo (el ciclo solo ve llamables).
    revisar_medido = _medir_llamable(medidor, "revisor", revisor)
    corregir_medido = _medir_llamable(medidor, "corrector", _crear_corrector(ejecucion, corrector, kit, agentes))
    anticipar_medido = _medir_llamable(medidor, "corrector_lote", corrector.anticipar)  # CR1
    resultado = await agentes.ciclo(
        EstadoCarrusel(textos, brief),
        revisar=revisar_medido,
        corregir=corregir_medido,
        emitir=ejecucion.emitir,
        anticipar=anticipar_medido,
    )

    # Sello: solo con las verificaciones vigentes (si un slide se re-revisó, cuentan las últimas).
    sello = calcular_sello(revisor.todas_las_verificaciones())
    # Si el ciclo escaló, requiere_humano; si no, depende de los hallazgos que sigan abiertos.
    estado_final = decidir_estado_final(
        ejecucion.eventos, escalado=(resultado.estado_final == "requiere_humano")
    )

    # Textos vigentes tras el ciclo (con las correcciones ya hechas): la base de cualquier re-verificación.
    textos_vigentes = dict(resultado.estado.textos)

    reverificar = _reverificador(ejecucion, brief, textos_vigentes, revisor, corrector, revisar_medido, corregir_medido,
                                 agentes, anticipar_medido)

    # Se pide la aprobación con el mismo estado y sello del cierre.
    if esperar_aprobacion:
        ejecucion.abrir_decision()
    await ejecucion.emitir(
        agente="sistema", tipo="aprobacion_solicitada",
        payload={
            "estado_revision": estado_final,
            "hallazgos_abiertos": len(hallazgos_abiertos(ejecucion.eventos)),
            "sello": sello,
        },
    )
    if esperar_aprobacion:
        ejecucion.avisar_cambio()  # con `aprobacion_solicitada` adentro: así un reinicio puede reanudar la espera
    return _Cierre(estado_final, sello, reverificar if esperar_aprobacion else None)


def _guardar_decision(ejecucion: Ejecucion, motivo: Rechazo, cierre: _Cierre, tipo: str, semaforo: dict) -> None:
    """Guarda en disco un rechazo o una excepción. Si el disco falla, la decisión vale igual y queda avisado."""
    registro = {**armar_registro(
        ejecucion.run_id, ejecucion.resolucion.plantilla_id, motivo, ejecucion.eventos,
        cierre.estado_final, _sello_vigente(ejecucion, cierre), tipo, semaforo,
    ), "dueno": ejecucion.dueno}  # SD1c-2: cada cliente ve y aprende de sus propios rechazos
    try:
        guardar_rechazo(config.RECHAZOS_ARCHIVO, registro)
    except OSError as exc:
        log.error("No se pudo guardar el rechazo o la excepción del run %s (%s): %s",
                  ejecucion.run_id, type(exc).__name__, exc)


async def _rechazar(ejecucion: Ejecucion, rechazo: Rechazo, cierre: _Cierre) -> None:
    """Guarda el rechazo y lo emite."""
    await asyncio.to_thread(_guardar_decision, ejecucion, rechazo, cierre, "rechazo", informe(ejecucion.eventos))
    payload = {"decision": "rechazada", "motivo": rechazo.motivo}
    payload |= {k: v for k, v in (("responsable", rechazo.responsable), ("esperado", rechazo.esperado)) if v}
    await ejecucion.emitir(agente="humano", tipo="rechazada", slide=rechazo.slide, payload=payload)


async def _aprobar(ejecucion: Ejecucion, decision: Any, cierre: _Cierre) -> str:
    """Emite las ediciones y la aprobación; devuelve el estado final, que sale del semáforo."""
    semaforo = informe(ejecucion.eventos, decision.ediciones)  # antes de emitir las ediciones: aún son de la decisión
    for ed in decision.ediciones:
        await ejecucion.emitir(
            agente="humano", tipo="editada", slide=ed.slide,
            payload={"campo": ed.campo, "texto_antes": ed.texto_antes, "texto_despues": ed.texto_despues},
        )
    payload = {"decision": "aprobada"}
    if decision.comentario:
        payload["comentario"] = decision.comentario
    if decision.excepcion and not semaforo["visto_bueno"]:
        payload["excepcion"] = {
            "motivo": decision.excepcion,
            "slides_en_rojo": [f["slide"] for f in semaforo["slides"] if f["color"] == "rojo"],
        }
        await asyncio.to_thread(_guardar_decision, ejecucion, Rechazo(decision.excepcion), cierre, "excepcion", semaforo)
    await ejecucion.emitir(agente="humano", tipo="aprobada", payload=payload)
    if "excepcion" in payload:
        return "aprobada_sin_visto_bueno"
    # El endpoint no deja llegar aquí en rojo sin excepción; si pasara, no se informa como aprobada. En verde el estado
    # sale de los eventos de AHORA: el del cierre es anterior a lo que se arregló en la espera, y un run aprobado en
    # verde quedaba «requiere_humano» y sin descarga (run_6b3f2657).
    return decidir_estado_final(ejecucion.eventos) if semaforo["visto_bueno"] else "requiere_humano"


async def _esperar_decision_con_reverificaciones(ejecucion: Ejecucion, cierre: _Cierre, timeout_seg: float) -> str:
    """Espera la decisión de la persona; entremedio puede re-verificar slides (A5) hasta el tope, sin cerrar el run.

    Devuelve el estado final. Cada re-verificación corre el revisor (y el corrector, en modo «agente») y emite sus
    eventos; después el run vuelve a esperar. Agotado el tope, el endpoint ya no acepta más pedidos.
    """
    while True:
        pedido = await ejecucion.esperar_pedido(timeout_seg if timeout_seg > 0 else None)
        if pedido is None:
            log.warning("El run %s no recibió decisión en %s s: queda en requiere_humano", ejecucion.run_id, timeout_seg)
            return "requiere_humano"
        clase, dato = pedido
        if clase == "reverificar":
            ejecucion.reverificando = True
            try:
                if cierre.reverificar is not None:
                    await cierre.reverificar(dato)
                ejecucion.rondas_reverif += 1
            finally:
                ejecucion.reverificando = False
                ejecucion.avisar_cambio()  # el resultado de la re-verificación también sobrevive a un reinicio
            continue  # el run sigue esperando la decisión, ahora con el semáforo actualizado
        if dato.rechazo is not None:
            await _rechazar(ejecucion, dato.rechazo, cierre)
            return "rechazada"
        return await _aprobar(ejecucion, dato, cierre)


async def _finalizar(
    ejecucion: Ejecucion, cierre: _Cierre, esperar_aprobacion: bool, timeout_seg: float,
    operativa: Callable[[], dict] | None = None,
) -> None:
    """Cierra el run: con aprobación humana espera la decisión, emite sus eventos y después `run_finalizada`.

    Orden: [editada]* → aprobada → run_finalizada, o bien rechazada → run_finalizada (estado «rechazada»).
    Si nadie decide en `timeout_seg` (0 o menos = sin límite),
    el run termina igual con estado `requiere_humano`. Aprobar con el semáforo en rojo exige una excepción y el
    run queda como `aprobada_sin_visto_bueno`: el sello cubre lo que escribió el modelo, no lo que decidió la persona.
    """
    estado_final = cierre.estado_final
    if esperar_aprobacion:
        estado_final = await _esperar_decision_con_reverificaciones(ejecucion, cierre, timeout_seg)
    await ejecucion.emitir(
        agente="sistema", tipo="run_finalizada",
        payload={
            "estado_final": estado_final,
            "fact_ledger_ref": referencia_fact_ledger(ejecucion.run_id),
            "sello": _sello_vigente(ejecucion, cierre),
        },
    )
    await asyncio.to_thread(_guardar_metricas, ejecucion, estado_final, operativa() if operativa else None)
    await ejecucion.cerrar()


async def _fuente_de_antes(
    ejecucion: Ejecucion, cargar: Callable[[str, Any], FuenteCargada] | None = None,
) -> FuenteCargada | None:
    """La fuente de un run reanudado; None si ya no está o cambió (las citas apuntarían a otro texto)."""
    referencia = (ejecucion.entrada.get("fuente") or {}).get("referencia")
    if not referencia:
        return None
    try:
        fuente = await asyncio.to_thread(cargar or cargar_fuente, referencia, carpeta_fuentes_de(ejecucion.dueno))
    except FuenteError as exc:
        log.info("Run %s reanudado sin re-verificación: la fuente no se pudo cargar (%s)", ejecucion.run_id, exc.mensaje)
        return None
    if fuente.sha256 != huella_indexada(ejecucion.eventos):
        log.warning("Run %s reanudado sin re-verificación: la fuente cambió desde que se escribió", ejecucion.run_id)
        return None
    return fuente


async def restaurar_reverificacion(
    ejecucion: Ejecucion, cliente: ClienteLLM, kit: dict, agentes: Agentes | None = None,
    cargar: Callable[[str, Any], FuenteCargada] | None = None,
) -> Callable[[Reverificacion], Any] | None:
    """Rearma el revisor y el corrector de un run reanudado (`runs/reanudacion.py`) para que la persona pueda seguir
    re-verificando y consultando al asesor. None si falta algo: sin plan guardado, la fuente ya no está o cambió
    (otra huella: las citas apuntarían a otro texto), o el run no es un carrusel (póster y Reel tienen otro flujo)."""
    agentes = agentes or Agentes()
    brief = brief_desde(ejecucion.material)
    entrada, resolucion = ejecucion.entrada, ejecucion.resolucion
    if brief is None or resolucion is None:
        return None
    fuente = await _fuente_de_antes(ejecucion, cargar)
    if fuente is None:
        return None
    lecciones = await asyncio.to_thread(bloques_por_agente, config.LECCIONES_ARCHIVO, config.LECCIONES_MAX_POR_AGENTE,
                                        visible_para(ejecucion.dueno))
    lecciones = {**lecciones, "redactor": bloque_evitar(terminos_a_evitar(kit)) + lecciones["redactor"]}
    revisor = RevisorCarrusel(
        cliente, resolucion, kit, entrada, fuente,
        revisar_codigo=agentes.revisar_codigo, revisar_fidelidad=agentes.revisar_fidelidad, con_ids=agentes.con_ids,
        lecciones=lecciones["revisor"],
    )
    corrector = CorrectorCarrusel(
        cliente, entrada, resolucion, fuente, redactar=agentes.redactar, lecciones=lecciones["redactor"],
        redactar_en_lote=agentes.redactar_lote, lote_max=config.CORRECCION_LOTE_MAX,
    )
    revisor.recordar(ejecucion.eventos)  # la fuente es la misma (huella): los veredictos siguen valiendo
    medidor = _Medidor(ejecucion.run_id, cliente)
    ejecucion.material_asesor = {
        n: tuple(fuente.fragmentos[i].texto for i in indices if 0 <= i < len(fuente.fragmentos))
        for n, indices in brief.fragmentos_por_slide.items()
    }
    return _reverificador(
        ejecucion, brief, textos_del_redactor(ejecucion.eventos), revisor, corrector,
        _medir_llamable(medidor, "revisor", revisor),
        _medir_llamable(medidor, "corrector", _crear_corrector(ejecucion, corrector, kit, agentes)), agentes,
        _medir_llamable(medidor, "corrector_lote", corrector.anticipar),
    )


async def reanudar_aprobacion(
    ejecucion: Ejecucion, timeout_seg: float | None = None, contexto: Any = None, agentes: Agentes | None = None,
) -> None:
    """Retoma la espera de la decisión de un run recuperado después de un reinicio (registro.obtener_o_cargar).

    El estado y el sello salen de su `aprobacion_solicitada`, igual que en el cierre normal. Con el contexto real
    (`contexto`: cliente LLM y kit) se rearman el revisor y el corrector: la persona puede seguir re-verificando y
    consultando al asesor como antes del reinicio. Si no se puede (ver `restaurar_reverificacion`), queda como antes:
    solo aprobar, editar o rechazar, y las rutas responden 409 con el motivo.
    """
    from app.runs.orquestador_reel import es_reel_solo

    pedido = next(e for e in reversed(ejecucion.eventos) if e["tipo"] == "aprobacion_solicitada")["payload"]
    reverificar = None
    if contexto is not None:
        try:
            if not _es_otra_pieza(ejecucion):
                reverificar = await restaurar_reverificacion(ejecucion, contexto.cliente, contexto.kit_para_run(), agentes)
            elif not es_reel_solo(ejecucion.entrada):  # póster: corrige el código, solo hace falta su fuente
                fuente = await _fuente_de_antes(ejecucion)
                reverificar = None if fuente is None else reverificador_poster(ejecucion, fuente)
        except Exception:  # rearmar es un extra: si falla, el run sigue esperando la decisión como antes
            log.exception("No se pudo rearmar la re-verificación de %s", ejecucion.run_id)
    if reverificar is not None:
        ejecucion.reanudada = False  # vuelve a tener todo: re-verificar, asesor y crítico visual
        log.info("Run %s reanudado con re-verificación", ejecucion.run_id)
    cierre = _Cierre(pedido["estado_revision"], pedido["sello"], reverificar)
    espera = config.APROBACION_TIMEOUT_SEG if timeout_seg is None else timeout_seg
    if not ejecucion.esperando_decision:
        ejecucion.abrir_decision()
    try:
        await _finalizar(ejecucion, cierre, True, espera)
    except EventoInvalido:
        log.error("Evento inválido al reanudar %s: la ejecución se cortó", ejecucion.run_id)
    except asyncio.CancelledError:
        raise  # otro apagado: sigue abierta y se reanuda de nuevo
    except Exception as exc:
        log.exception("Fallo al reanudar %s", ejecucion.run_id)
        await ejecucion.fallar(f"Error inesperado al reanudar ({type(exc).__name__}); el detalle está en el registro.")


def _es_otra_pieza(ejecucion: Ejecucion) -> bool:
    """Póster o Reel solo: su re-verificación no es la del carrusel (no se rearma)."""
    from app.runs.orquestador_poster import es_poster
    from app.runs.orquestador_reel import es_reel_solo

    ficha = getattr(ejecucion.resolucion, "ficha", None) or {}
    return es_reel_solo(ejecucion.entrada) or es_poster(ficha)


def _guardar_metricas(ejecucion: Ejecucion, estado_final: str, operativa: dict | None = None) -> None:
    """Guarda las métricas del run (plan M1). Si el disco falla, el run cierra igual y queda avisado."""
    if ejecucion.run_id in OLVIDADOS:  # se eliminó la cuenta
        return
    try:
        fuente = str((ejecucion.entrada.get("fuente") or {}).get("referencia", ""))
        metricas = armar_metricas(
            ejecucion.run_id, fuente, ejecucion.resolucion.plantilla_id, ejecucion.eventos, estado_final,
            ejecucion.rondas_reverif, operativa,
        )
        metricas = {**metricas, "dueno": ejecucion.dueno}  # SD1c-2: Calidad muestra a cada uno lo suyo
        guardar_metricas(config.METRICAS_ARCHIVO, metricas)
    except OSError as exc:
        log.error("No se pudieron guardar las métricas del run %s (%s): %s",
                  ejecucion.run_id, type(exc).__name__, exc)


async def ejecutar_run_real(
    ejecucion: Ejecucion,
    fuente: FuenteCargada,
    cliente: ClienteLLM,
    kit: dict,
    agentes: Agentes | None = None,
    timeout_seg: float | None = None,
    esperar_aprobacion: bool | None = None,
    aprobacion_timeout_seg: float | None = None,
) -> None:
    """Ejecuta el flujo real de una ejecución y cierra la `Ejecucion` (terminada o fallida).

    `cliente` se construye una sola vez al arrancar el servidor; `kit` es el kit de marca ya
    cargado; `agentes` solo se pasa en las pruebas (por defecto, los agentes reales).
    `timeout_seg` es el tope del trabajo de los agentes; sin valor se usa config.RUN_TIMEOUT_SEG (0 o menos = sin tope).
    `esperar_aprobacion` (sin valor, config.APROBACION_HUMANA) hace que el run espere la decisión de una persona
    hasta `aprobacion_timeout_seg` (sin valor, config.APROBACION_TIMEOUT_SEG); esa espera NO cuenta para `timeout_seg`.
    Al terminar, sea cual sea el desenlace, deja en el log el resumen de tiempos por etapa.
    """
    agentes = agentes or Agentes()
    tope = config.RUN_TIMEOUT_SEG if timeout_seg is None else timeout_seg
    esperar = config.APROBACION_HUMANA if esperar_aprobacion is None else esperar_aprobacion
    espera_max = config.APROBACION_TIMEOUT_SEG if aprobacion_timeout_seg is None else aprobacion_timeout_seg
    # El medidor se crea aquí (y no dentro de `_correr`) para poder imprimir el resumen aunque el run falle.
    medidor = _Medidor(ejecucion.run_id, cliente)
    # El límite se guarda en una variable para poder preguntarle después si fue él quien venció.
    limite = asyncio.timeout(tope if tope > 0 else None)
    try:
        async with limite:
            # RM1-d4: el póster lo arma el Director creativo con su propio flujo; el cierre es el mismo.
            from app.runs.orquestador_poster import correr_poster, es_poster
            from app.runs.orquestador_reel import correr_reel, es_reel_solo

            # PO1-c5 (c5-8a): «Reel» solo lo escribe el Director del Reel, sin la línea del carrusel.
            if es_reel_solo(ejecucion.entrada):
                correr = correr_reel
            else:
                correr = correr_poster if es_poster(ejecucion.resolucion.ficha) else _correr
            cierre = await correr(ejecucion, fuente, cliente, kit, agentes, medidor, esperar)
        medidor.cerrar_creacion()
        hasta_aprobacion = medidor.transcurrido()  # el trabajo de los agentes, sin la espera de la persona
        # Fuera del tope de los agentes: esperar a una persona no debe agotar el tiempo del run.
        await _finalizar(ejecucion, cierre, esperar, espera_max, lambda: medidor.operativa(hasta_aprobacion))
    except EventoInvalido:
        # La Ejecucion ya quedó FALLIDA con los motivos; no hay nada más que hacer.
        log.error("Evento inválido en %s: la ejecución se cortó", ejecucion.run_id)
    except asyncio.CancelledError:
        # Apagado del servidor: se avisa a los lectores y se deja propagar la cancelación. Si esperaba la decisión,
        # queda abierta: el registro la guarda así y, al volver, se reanuda la espera (`reanudar_aprobacion`).
        if not ejecucion.esperando_decision:
            await ejecucion.fallar("La ejecución se canceló porque el servidor se apagó.")
        raise
    except (AgenteError, LLMError) as exc:
        # Fallo esperable de un agente o del cliente LLM: se muestra su mensaje, que es apto para el usuario.
        log.warning("Fallo de agente en %s (%s): %s", ejecucion.run_id, getattr(exc, "codigo", "?"), exc)
        await ejecucion.fallar(getattr(exc, "mensaje", None) or str(exc))
    except TimeoutError:
        # Solo es el tope global si venció nuestro límite; un TimeoutError de otro origen es un fallo inesperado.
        if limite.expired():
            log.warning("El run %s superó el tope de %s s", ejecucion.run_id, tope)
            await ejecucion.fallar(f"La ejecución superó el tiempo máximo ({tope:g} s) y se detuvo.")
        else:
            log.exception("Timeout inesperado en %s", ejecucion.run_id)
            await ejecucion.fallar(
                "Error inesperado del orquestador (TimeoutError); el detalle está en el registro del servidor."
            )
    except Exception as exc:  # cualquier fallo inesperado: visible, pero sin filtrar detalles al cliente
        log.exception("Fallo inesperado en %s", ejecucion.run_id)
        await ejecucion.fallar(
            f"Error inesperado del orquestador ({type(exc).__name__}); el detalle está en el registro del servidor."
        )
    finally:
        # Siempre se deja el resumen de tiempos (éxito, error, tope o cancelación): es el dato que buscamos.
        log.info("%s", medidor.resumen())