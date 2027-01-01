"""Registro en memoria de las ejecuciones (runs) y su buffer de eventos.

Cada ejecución guarda sus eventos ya validados, con seq consecutivo desde 1. El SSE lee de
ese buffer y se despierta con una Condition cuando llega un evento nuevo o la ejecución termina.
Los runs viven en la memoria del proceso (la app debe correr con UN solo worker) y, desde P2a, se guardan en el
almacén (`app/almacen`) al esperar la decisión, al terminar y al apagar: después de un reinicio se recuperan bajo demanda
(`obtener_o_cargar`), de solo lectura. Excepción: uno que esperaba la aprobación se REANUDA, y si es reciente vuelve solo
al arrancar (`retomar_pendientes`).
"""

import asyncio
import json
import logging
import re
import secrets
import time
from collections import deque
from collections.abc import Callable, Coroutine
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, is_dataclass
from datetime import datetime, timedelta, timezone
from enum import Enum
from functools import lru_cache

from app.almacen import AlmacenError
from app import config
from app.events.validador import comprobar_evento
from app.resolution import Resolucion
from app.runs import persistencia

log = logging.getLogger(__name__)


# Imágenes de un run (recortes de la fuente): referencia segura para una URL, tipos permitidos y topes de memoria.
REFERENCIA_IMAGEN = re.compile(r"[a-z0-9_-]{1,40}")
MIME_IMAGEN = ("image/jpeg", "image/png")
IMAGEN_MAX_BYTES = 2 * 1024 * 1024
DIAS_PENDIENTES = 7  # hasta cuándo una pieza sin decidir vuelve sola después de un reinicio
IMAGENES_MAX_POR_RUN = 21  # las de la pieza (hasta 8), el logo (E4-2), las del Reel que se arma (hasta 6, RV3k) y las del guardado (6, RV5)


class EstadoRun(str, Enum):
    """Ciclo de vida de una ejecución."""

    EN_CURSO = "en_curso"  # el orquestador sigue emitiendo
    TERMINADA = "terminada"  # emitió run_finalizada y no hay más eventos
    FALLIDA = "fallida"  # un evento fue inválido o el orquestador falló


class EventoInvalido(Exception):
    """Un evento no cumple el contrato: la ejecución se corta con error visible."""

    def __init__(self, motivos: list[str]):
        super().__init__("; ".join(motivos))
        self.motivos = motivos  # los mismos motivos que viajan por SSE en evento_invalido


class LimiteDeRuns(Exception):
    """Ya hay el máximo de ejecuciones simultáneas en curso."""


class Ejecucion:
    """Una ejecución: su entrada, su resolución, su buffer de eventos y su estado."""

    def __init__(self, run_id: str, entrada: dict, resolucion, origen: str):
        self.run_id = run_id
        self.entrada = entrada  # entrada ya validada contra el esquema
        self.resolucion = resolucion  # plantilla y número de slides ya decididos
        self.origen = origen  # "real" o "grabado"; el servidor no lo reescribe después
        self.tareas: set[asyncio.Task] = set()  # lo que corre para este run (se cancela al eliminar la cuenta)
        self.dueno = "local"  # SD1c: id del usuario que lo creó (lo fija `RegistroRuns.crear` o lo guardado)
        self.marca: dict = {}  # E4-2: la firma de la imagen (nombre, usuario, logo); viaja en run_iniciada
        self.creado = datetime.now().astimezone().isoformat(timespec="seconds")  # SD1f: para «Mis carruseles»
        self.estado = EstadoRun.EN_CURSO
        self.eventos: list[dict] = []  # eventos válidos; el evento de seq N está en el índice N-1
        # Si falla: {"nombre": "evento_invalido" | "run_error", "datos": {...}} para el SSE.
        self.fallo: dict | None = None
        # PO1-c5 (c5-8a): con «Reel» solo, el guion que escribió el Director del Reel (va directo al MP4, sin otra
        # llamada). Vive en memoria: tras un reinicio, el Reel automático lo vuelve a pedir al Director del video.
        self.guion_reel: dict | None = None
        # c5-8c: lo que se hace apenas se pide la aprobación (el render previo del Reel); lo deja `finalizar_con_reel`.
        self.al_pedir_aprobacion: Callable[[], Any] | None = None
        # Se llama una vez si el run termina FALLIDO (error del sistema, nunca de la persona): devuelve su cupo.
        self.al_fallar: Callable[[], None] | None = None
        self._cond = asyncio.Condition()  # despierta a los lectores del SSE
        # Aprobación humana: el orquestador abre la espera, el endpoint registra la decisión y despierta al orquestador.
        self._esperando_decision = False
        self._decision = None  # la `Decision` registrada (aprobacion.py); solo se acepta una
        # Re-verificación (A5): mientras espera la decisión, la persona puede pedir que un slide se vuelva a verificar.
        # El pedido y la decisión final comparten un solo turno (`_pedido`); el orquestador lo consume y vuelve a esperar.
        self._pedido = None  # ("decidir", Decision) | ("reverificar", pedido); None = nada pendiente
        self._pedido_lista = asyncio.Event()
        self.reverificando = False  # True mientras el orquestador re-verifica un slide (el endpoint responde 409)
        self.decidir_hasta: str | None = None  # UX1: cuándo vence la espera de la decisión (ISO); None = sin plazo
        self.rondas_reverif = 0  # cuántas re-verificaciones ya se corrieron (tope en config)
        # Guardado durante la re-verificación (2026-12-24): reloj inyectable y cuándo se guardó por última vez.
        self.reloj: Callable[[], float] = time.monotonic
        self._guardado_reverif: float | None = None
        # Asesor: los fragmentos de la fuente de cada slide (los pone el orquestador) y si hay una consulta en curso.
        self.material_asesor: dict[int, tuple[str, ...]] = {}
        self.asesorando = False
        self.revisando_visual = False  # F4 tanda 3: el crítico visual mira los slides armados
        # Imágenes del run (recortes de la fuente) que el navegador pide por URL: referencia -> (bytes, tipo MIME).
        self._imagenes: dict[str, tuple[bytes, str]] = {}
        # P2a: el registro pone acá cómo guardar el run (None = sin almacén) y recuerda qué imágenes ya guardó.
        self.al_cambiar: Callable[["Ejecucion"], None] | None = None
        self.imagenes_guardadas: set[str] = set()
        self.ultimo_guardado: asyncio.Task | None = None  # los guardados de un run se escriben en orden
        # Reanudado después de un reinicio: solo se puede aprobar, editar o rechazar (sin re-verificar ni asesor,
        # porque el material de los agentes no sobrevive al reinicio).
        self.reanudada = False
        # SD3a: el registro pone acá cómo devolver el turno de generación (None = no tiene turno). Se llama al pedir
        # la aprobación (esperar a una persona no ocupa un turno) y al terminar; llamarlo de más no hace nada.
        self.liberar_turno: Callable[[], None] | None = None
        # Retoques de diseño con el carrusel ya terminado (hoy, el efecto de las letras); van aparte de los eventos.
        self.ajustes: dict = {}
        # El plan del estratega (ángulo, tono y fragmentos de cada slide): no viaja en los eventos y se guarda para
        # poder re-verificar después de un reinicio (`orquestador_real.restaurar_reverificacion`).
        self.material: dict | None = None

    def soltar_turno(self) -> None:
        """Devuelve el turno de generación (si lo tenía) para que arranque el siguiente de la fila."""
        liberar, self.liberar_turno = self.liberar_turno, None
        if liberar is not None:
            liberar()

    def _guardar_si_reverifica(self) -> None:
        """Durante una re-verificación, guarda el run con los eventos nuevos (como mucho cada REVERIF_GUARDADO_SEG).

        Antes se guardaba solo al terminar: un reinicio a mitad de camino perdía todo lo que el revisor y el corrector
        habían emitido. El cierre sigue guardando al final (`avisar_cambio` del orquestador), así nada queda afuera.
        """
        if not self.reverificando:
            self._guardado_reverif = None
            return
        ahora = self.reloj()
        if self._guardado_reverif is not None and ahora - self._guardado_reverif < config.REVERIF_GUARDADO_SEG:
            return
        self._guardado_reverif = ahora
        self.avisar_cambio()

    def avisar_cambio(self) -> None:
        """Pide guardar el run en el almacén (si hay); un fallo al guardar nunca corta el run."""
        if self.al_cambiar is not None:
            self.al_cambiar(self)

    def foto_para_guardar(self) -> tuple[bytes, dict[str, tuple[bytes, str]]]:
        """El run.json de este momento y las imágenes que todavía no se guardaron."""
        run_json = persistencia.serializar(
            self.run_id, self.entrada, self.origen, self.estado.value, self.fallo, list(self.eventos),
            {r: m for r, (_d, m) in self._imagenes.items()},
            asdict(self.resolucion) if is_dataclass(self.resolucion) else None, self.dueno, self.ajustes,
            self.material, self.rondas_reverif,
        )
        nuevas = {r: v for r, v in self._imagenes.items() if r not in self.imagenes_guardadas}
        return run_json, nuevas

    def guardar_imagen(self, referencia: str, datos: bytes, mime: str) -> None:
        """Guarda una imagen del run. Lanza ValueError si la referencia, el tipo o el tamaño no valen, o si ya hay demasiadas."""
        if not REFERENCIA_IMAGEN.fullmatch(referencia):
            raise ValueError(f"Referencia de imagen inválida: {referencia!r} (solo a-z, 0-9, _ y -, hasta 40).")
        if mime not in MIME_IMAGEN:
            raise ValueError(f"Tipo de imagen no permitido: {mime!r}.")
        if not datos or len(datos) > IMAGEN_MAX_BYTES:
            raise ValueError(f"La imagen debe pesar entre 1 byte y {IMAGEN_MAX_BYTES} bytes.")
        if referencia not in self._imagenes and len(self._imagenes) >= IMAGENES_MAX_POR_RUN:
            raise ValueError(f"Un run guarda como mucho {IMAGENES_MAX_POR_RUN} imágenes.")
        self._imagenes[referencia] = (datos, mime)

    def quitar_imagenes(self, prefijo: str, salvo: set[str]) -> None:
        """Saca las imágenes cuya referencia empieza con `prefijo`, menos las de `salvo` (RV3k: las del Reel anterior)."""
        for referencia in [r for r in self._imagenes if r.startswith(prefijo) and r not in salvo]:
            del self._imagenes[referencia]
            self.imagenes_guardadas.discard(referencia)

    def obtener_imagen(self, referencia: str) -> tuple[bytes, str] | None:
        """(bytes, MIME) de la imagen guardada, o None si no existe."""
        return self._imagenes.get(referencia)

    @property
    def decision_recibida(self) -> bool:
        return self._decision is not None

    @property
    def esperando_decision(self) -> bool:
        """True mientras el run espera la decisión de una persona (el endpoint responde 409 si no)."""
        return self._esperando_decision

    def abrir_decision(self) -> None:
        """Abre la espera. Se llama ANTES de emitir `aprobacion_solicitada`, así nadie decide antes de tiempo."""
        self._esperando_decision = True
        self.avisar_cambio()  # el carrusel ya está armado: que sobreviva a un reinicio

    def _poner_pedido(self, item) -> bool:
        """Deja un turno para el orquestador. False si no se espera, ya se decidió, hay otro turno sin consumir
        o se está re-verificando. Una decisión final cierra la puerta a más turnos."""
        if not self._esperando_decision or self._decision is not None or self._pedido is not None or self.reverificando:
            return False
        if item[0] == "decidir":
            self._decision = item[1]  # a partir de aquí no se aceptan más turnos
        self._pedido = item
        self._pedido_lista.set()
        return True

    def registrar_decision(self, decision) -> bool:
        """Guarda la decisión final y despierta al orquestador. False si no se esperaba o ya había una (solo vale la primera)."""
        return self._poner_pedido(("decidir", decision))

    @property
    def reverificacion_en_curso(self) -> bool:
        """Hay una re-verificación pedida (aún sin tomar) o en marcha: la tarjeta espera su resultado."""
        return self.reverificando or (self._pedido is not None and self._pedido[0] == "reverificar")

    def registrar_reverificacion(self, pedido) -> bool:
        """Pide re-verificar un slide sin cerrar el run. False si no se espera, ya se decidió o hay otro turno/consulta en curso."""
        return self._poner_pedido(("reverificar", pedido))

    async def esperar_pedido(self, timeout: float | None):
        """Espera el próximo turno (decisión final o re-verificación) hasta `timeout` s (None = sin límite).

        Devuelve ("decidir", Decision) | ("reverificar", pedido), o None si venció sin nada. Una decisión final
        cierra la espera; una re-verificación la deja abierta para que el orquestador vuelva a esperar.
        """
        vence = None if timeout is None else datetime.now(timezone.utc) + timedelta(seconds=timeout)
        self.decidir_hasta = vence.isoformat(timespec="seconds") if vence else None
        try:
            await asyncio.wait_for(self._pedido_lista.wait(), timeout)
        except asyncio.TimeoutError:
            self._esperando_decision = False
            return None
        item = self._pedido
        self._pedido = None
        self._pedido_lista.clear()
        if item[0] == "decidir":
            self._esperando_decision = False  # final: una decisión tardía recibe 409
        return item

    async def emitir(self, agente: str, tipo: str, payload: dict, slide: int | None = None, causa: int | None = None) -> dict:
        """Arma el evento, lo valida contra el contrato y lo agrega al buffer.

        Un evento inválido NO entra al buffer: la ejecución pasa a FALLIDA con los motivos
        (el SSE los entrega como evento_invalido) y se lanza EventoInvalido.
        """
        evento = {
            "version": "0.1",
            "run_id": self.run_id,
            "seq": len(self.eventos) + 1,  # consecutivo, sin huecos
            "timestamp": datetime.now().astimezone().isoformat(timespec="milliseconds"),
            "origen": self.origen,
            "agente": agente,
            "tipo": tipo,
            "payload": payload,
        }
        # slide y causa solo viajan en los eventos que los usan.
        if slide is not None:
            evento["slide"] = slide
        if causa is not None:
            evento["causa"] = causa
        motivos = comprobar_evento(evento)
        if motivos:  # contrato roto: error visible, nunca se silencia
            await self.terminar(
                EstadoRun.FALLIDA,
                {"nombre": "evento_invalido", "datos": {"seq": evento["seq"], "tipo": tipo, "motivos": motivos}},
            )
            raise EventoInvalido(motivos)
        async with self._cond:
            self.eventos.append(evento)
            self._cond.notify_all()  # avisa a los lectores que hay un evento nuevo
        self._guardar_si_reverifica()
        if tipo == "aprobacion_solicitada":  # SD3a: ahora espera a una persona; el turno es para el siguiente
            self.soltar_turno()
        return evento

    async def terminar(self, estado: EstadoRun, fallo: dict | None = None) -> None:
        """Cierra la ejecución (una sola vez) y despierta a los lectores."""
        async with self._cond:
            if self.estado != EstadoRun.EN_CURSO:  # ya estaba cerrada: no se pisa el primer resultado
                return
            self.estado = estado
            self.fallo = fallo
            self._cond.notify_all()
        self.soltar_turno()
        self.avisar_cambio()
        if estado == EstadoRun.FALLIDA and self.al_fallar is not None:
            aviso, self.al_fallar = self.al_fallar, None  # una sola vez
            try:
                await asyncio.to_thread(aviso)
            except Exception:  # devolver el cupo nunca tapa el error del run
                log.exception("No se pudo devolver el cupo del run %s", self.run_id)

    async def cerrar(self) -> None:
        """Marca la ejecución como terminada con éxito."""
        await self.terminar(EstadoRun.TERMINADA)

    async def fallar(self, mensaje: str) -> None:
        """Marca la ejecución como fallida por un error inesperado (mensaje SSE run_error)."""
        await self.terminar(EstadoRun.FALLIDA, {"nombre": "run_error", "datos": {"motivos": [mensaje]}})

    async def esperar_cambio(self, indice: int, timeout: float) -> bool:
        """Espera hasta que haya un evento más allá de `indice` o la ejecución se cierre.

        Devuelve False si pasó el `timeout` sin cambios (el SSE envía entonces un latido).
        """
        async with self._cond:
            try:
                await asyncio.wait_for(
                    self._cond.wait_for(lambda: len(self.eventos) > indice or self.estado != EstadoRun.EN_CURSO),
                    timeout,
                )
            except asyncio.TimeoutError:  # nada nuevo en este intervalo
                return False
        return True


class RegistroRuns:
    """Todas las ejecuciones del proceso, con una cola de generación y un tope de ejecuciones conservadas.

    SD3a · Cola justa: `max_activos` es cuántos runs generan a la vez (turnos); los demás esperan en una fila FIFO
    (`max_en_fila`; con la fila llena, LimiteDeRuns → 429). Un run devuelve su turno al pedir la aprobación (esperar a
    una persona no gasta LLM) y al terminar. Con CUENTAS=1, cada usuario tiene a lo sumo un run en la fila o generando.
    """

    def __init__(self, max_activos: int, max_conservados: int, almacen=None, max_en_fila: int = 20):
        self.max_activos = max_activos
        self.max_en_fila = max_en_fila
        self.max_conservados = max_conservados
        self._fila: deque[tuple[Ejecucion, Coroutine]] = deque()  # esperan turno, en orden de llegada
        self._generando: set[str] = set()  # run_id con turno
        self.almacen = almacen  # P2a: dónde se guardan los runs (None = solo memoria, como en los tests)
        # Corutina que retoma la espera de la decisión de un run recuperado (None = ninguno se reanuda).
        self.al_reanudar: Callable[[Ejecucion], Coroutine] | None = None
        self._runs: dict[str, Ejecucion] = {}  # en orden de creación
        self._cargando: dict[str, asyncio.Task] = {}  # run_id -> lectura en curso del almacén (una sola por run)
        self._tareas: set[asyncio.Task] = set()  # referencia fuerte: si no, el recolector las borra
        self._guardados: set[asyncio.Task] = set()  # escrituras en curso: al apagar se esperan, no se cancelan

    def _nuevo_id(self) -> str:
        """Genera un run_id `run_` + 8 hex (cumple ^run_[a-z0-9_]{3,40}$) que no esté en uso."""
        while True:  # un choque entre 4.300 millones de valores es casi imposible, pero se comprueba
            run_id = "run_" + secrets.token_hex(4)
            if run_id not in self._runs:
                return run_id

    def crear(self, entrada: dict, resolucion, origen: str, dueno: str = "local") -> Ejecucion:
        """Registra una ejecución nueva de `dueno` (SD1c). Lanza LimiteDeRuns si la fila está llena o (con cuentas)
        si ese usuario ya tiene un carrusel en la fila o generándose."""
        if config.CUENTAS and any(r.dueno == dueno for r in self._en_camino()):
            raise LimiteDeRuns("Ya tienes un carrusel generándose. Cuando llegue a la aprobación puedes empezar otro.")
        if len(self._fila) >= self.max_en_fila:
            raise LimiteDeRuns(f"La fila está llena ({self.max_en_fila} carruseles esperando). Prueba en un rato.")
        ejecucion = Ejecucion(self._nuevo_id(), entrada, resolucion, origen)
        ejecucion.dueno = dueno
        if self.almacen is not None:
            ejecucion.al_cambiar = self._programar_guardado
        self._runs[ejecucion.run_id] = ejecucion
        self._podar()
        return ejecucion

    def _podar(self) -> None:
        """Descarta las ejecuciones terminadas más viejas por encima del máximo conservado."""
        terminadas = [rid for rid, r in self._runs.items() if r.estado != EstadoRun.EN_CURSO]
        exceso = len(terminadas) - self.max_conservados
        # Las más viejas están primero (el diccionario conserva el orden de creación).
        for rid in terminadas[: max(exceso, 0)]:
            del self._runs[rid]

    def en_memoria(self) -> list[Ejecucion]:
        """Las ejecuciones que el registro tiene en memoria (vivas y terminadas recientes), en orden de creación."""
        return list(self._runs.values())

    def obtener(self, run_id: str) -> Ejecucion | None:
        """Devuelve la ejecución con ese id, o None si no existe (o ya se descartó)."""
        return self._runs.get(run_id)

    async def obtener_o_cargar(self, run_id: str) -> Ejecucion | None:
        """La de memoria o, si no está (reinicio o poda), la recupera del almacén: de solo lectura."""
        ejecucion = self._runs.get(run_id)
        if ejecucion is not None or self.almacen is None:
            return ejecucion
        # Abrir una pieza hace varios pedidos juntos (eventos, informe, ajustes): comparten una sola lectura.
        tarea = self.precargar(run_id)
        return await asyncio.shield(tarea)  # si un pedido se corta, los demás siguen esperando la misma

    def precargar(self, run_id: str) -> asyncio.Task:
        """Empieza a traer el run del almacén (o devuelve la lectura que ya está en curso)."""
        tarea = self._cargando.get(run_id)
        if tarea is None:
            tarea = self._cargando[run_id] = asyncio.create_task(self._cargar(run_id))

            def soltar(t: asyncio.Task) -> None:
                self._cargando.pop(run_id, None)
                if not t.cancelled():
                    t.exception()  # nadie la esperaba: el próximo pedido vuelve a intentar y ahí se informa
            tarea.add_done_callback(soltar)
        return tarea

    async def retomar_pendientes(self, cerrados: set[str], ahora: datetime | None = None) -> list[str]:
        """Al arrancar: vuelve a la memoria lo que esperaba una decisión, para que siga en «Mis piezas» (antes solo
        volvía si alguien abría su enlace, y parecía un trabajo perdido). `cerrados`: los que ya tienen métricas.
        Solo lo guardado en los últimos `DIAS_PENDIENTES`: lo más viejo no se toca y se sigue abriendo por su enlace."""
        if self.almacen is None or self.al_reanudar is None:
            return []
        almacen, desde = self.almacen, (ahora or datetime.now(timezone.utc)) - timedelta(days=DIAS_PENDIENTES)

        def espera(run_id: str) -> bool:
            try:
                datos = json.loads(almacen.leer(persistencia.clave_run(run_id)) or b"{}")
            except (AlmacenError, ValueError):
                return False
            return (datos.get("estado") == EstadoRun.EN_CURSO.value and bool(datos.get("resolucion"))
                    and esperaba_aprobacion(datos.get("eventos") or []))

        def buscar() -> list[str]:
            recientes = [clave.split("/")[1] for clave, fecha in almacen.fechas("runs/").items()
                         if clave.endswith("/run.json") and fecha >= desde]
            faltan = [r for r in recientes if r not in cerrados and r not in self._runs]
            with ThreadPoolExecutor(max_workers=8) as grupo:
                return [r for r, si in zip(faltan, grupo.map(espera, faltan)) if si]

        pendientes = await asyncio.to_thread(buscar)
        for run_id in pendientes:
            await self.obtener_o_cargar(run_id)
        if pendientes:
            log.info("Siguen esperando una decisión después del reinicio: %s", ", ".join(pendientes))
        return pendientes

    async def _cargar(self, run_id: str) -> Ejecucion | None:
        try:
            datos = await asyncio.to_thread(persistencia.leer, self.almacen, run_id)
        except AlmacenError:  # almacén caído: la API responde 503 (el run puede existir; decir «no existe» asusta)
            raise
        except Exception as exc:  # guardado dañado: se informa como «no existe» y queda en el registro
            log.warning("No se pudo leer el run %s del almacén: %s", run_id, exc)
            return None
        if datos is None:
            return None
        ejecucion = self._runs.get(run_id)  # otro pedido pudo cargarlo mientras se leía
        if ejecucion is None:
            ejecucion = _desde_guardado(datos, reanudar=self.al_reanudar is not None)
            self._runs[run_id] = ejecucion
            # Uno terminado solo se vuelve a guardar si se retoca su diseño (ajustes); sus eventos no cambian.
            ejecucion.al_cambiar = self._programar_guardado
            if ejecucion.reanudada:
                ejecucion._esperando_decision = True  # ya, sin esperar a la tarea: una decisión puede llegar enseguida
                self.lanzar(self.al_reanudar(ejecucion), ejecucion)
                log.info("Run %s recuperado esperando la aprobación: se reanuda la espera", run_id)
            self._podar()
        return ejecucion

    def _programar_guardado(self, ejecucion: Ejecucion) -> None:
        """Toma la foto del run ahora (en el hilo del servidor) y la escribe en otro hilo."""
        if self.almacen is None:
            return
        run_json, nuevas = ejecucion.foto_para_guardar()
        ejecucion.imagenes_guardadas.update(nuevas)
        almacen = self.almacen
        anterior = ejecucion.ultimo_guardado

        async def escribir() -> None:
            # En orden: si el guardado anterior sigue escribiendo, se espera; si no, una foto vieja podía terminar
            # después y pisar a la nueva (se perdía `aprobacion_solicitada` y el run no se podía reanudar).
            if anterior is not None:
                await asyncio.gather(anterior, return_exceptions=True)
            try:
                await asyncio.to_thread(persistencia.guardar, almacen, ejecucion.run_id, run_json, nuevas)
            except Exception as exc:
                ejecucion.imagenes_guardadas.difference_update(nuevas)  # se reintentan en el próximo guardado
                log.warning("No se pudo guardar el run %s: %s", ejecucion.run_id, exc)

        try:
            tarea = asyncio.get_running_loop().create_task(escribir())
        except RuntimeError:  # sin bucle (uso síncrono en tests): se escribe ya
            asyncio.run(escribir())
            return
        ejecucion.ultimo_guardado = tarea
        self._guardados.add(tarea)
        tarea.add_done_callback(self._guardados.discard)

    def _en_camino(self) -> list[Ejecucion]:
        """Los que esperan turno o generan (no los que esperan a una persona)."""
        return [e for e, _ in self._fila] + [self._runs[i] for i in self._generando if i in self._runs]

    def posicion(self, run_id: str) -> int | None:
        """SD3a · 0 = generando; 1, 2… = lugar en la fila; None = ni en la fila ni generando."""
        if run_id in self._generando:
            return 0
        return next((i for i, (e, _) in enumerate(self._fila, 1) if e.run_id == run_id), None)

    def encolar(self, ejecucion: Ejecucion, corutina: Coroutine) -> None:
        """SD3a · Pone el run en la fila; arranca en cuanto haya un turno libre (puede ser ahora mismo)."""
        self._fila.append((ejecucion, corutina))
        self._despachar()

    def _despachar(self) -> None:
        while self._fila and len(self._generando) < self.max_activos:
            ejecucion, corutina = self._fila.popleft()
            if ejecucion.estado != EstadoRun.EN_CURSO:  # se cerró mientras esperaba: no gasta un turno
                corutina.close()
                continue
            run_id = ejecucion.run_id
            self._generando.add(run_id)
            ejecucion.liberar_turno = lambda rid=run_id: self._liberar(rid)
            self.lanzar(corutina, ejecucion).add_done_callback(lambda _t, e=ejecucion: e.soltar_turno())

    def _liberar(self, run_id: str) -> None:
        if run_id in self._generando:
            self._generando.discard(run_id)
            self._despachar()

    def lanzar(self, corutina: Coroutine, ejecucion: Ejecucion | None = None) -> asyncio.Task:
        """Lanza la corutina ya (sin turno: reanudaciones y pruebas) y guarda la tarea hasta que termine."""
        tarea = asyncio.create_task(corutina)
        self._tareas.add(tarea)
        tarea.add_done_callback(self._tareas.discard)  # se suelta sola al terminar
        if ejecucion is not None:
            ejecucion.tareas.add(tarea)
            tarea.add_done_callback(ejecucion.tareas.discard)
        return tarea

    async def olvidar(self, dueno: str) -> set[str]:
        """Corta todo lo que corre para ese usuario y saca sus runs de la memoria (se elimina su cuenta). Devuelve sus
        run_id. Nada de lo cortado se vuelve a guardar."""
        return await self._cortar([e for e in self._runs.values() if e.dueno == dueno], "La cuenta se eliminó.")

    async def olvidar_pieza(self, run_id: str) -> bool:
        """UF3 · La persona canceló o borró una pieza: se corta lo que esté haciendo y sale de la memoria. True si estaba
        en la fila sin haber arrancado (no gastó nada: su cupo se devuelve)."""
        persistencia.OLVIDADOS.add(run_id)  # también si no estaba en memoria: un video a medio hacer no la revive
        ejecucion = self._runs.get(run_id)
        if ejecucion is None:
            return False
        sin_arrancar = (self.posicion(run_id) or 0) > 0
        devolver = ejecucion.al_fallar if sin_arrancar else None
        await self._cortar([ejecucion], "Cancelaste esta pieza.")
        if devolver is not None:
            await asyncio.to_thread(devolver)
        return sin_arrancar

    async def _cortar(self, suyas: list[Ejecucion], motivo: str) -> set[str]:
        ids = {e.run_id for e in suyas}
        persistencia.OLVIDADOS.update(ids)
        for ejecucion, corutina in [par for par in self._fila if par[0].run_id in ids]:
            self._fila.remove((ejecucion, corutina))
            corutina.close()
        for ejecucion in suyas:
            ejecucion.al_cambiar = ejecucion.al_fallar = ejecucion.al_pedir_aprobacion = None
            await ejecucion.fallar(motivo)  # suelta a quien la estuviera mirando, con el motivo de verdad
        tareas = [t for e in suyas for t in e.tareas]
        for tarea in tareas:
            tarea.cancel()
        await asyncio.gather(*tareas, return_exceptions=True)
        await asyncio.gather(*(e.ultimo_guardado for e in suyas if e.ultimo_guardado), return_exceptions=True)
        for ejecucion in suyas:
            self._runs.pop(ejecucion.run_id, None)
        return ids

    async def cancelar_todo(self) -> None:
        """Cancela las tareas pendientes (apagado de la app) y espera a que acaben."""
        while self._fila:  # los que esperaban turno nunca arrancaron: sin eventos, no hay nada que guardar
            self._fila.popleft()[1].close()
        tareas = list(self._tareas)
        for tarea in tareas:  # cada tarea pendiente recibe la cancelación
            tarea.cancel()
        await asyncio.gather(*tareas, return_exceptions=True)
        # P2a: lo que siga abierto se guarda tal como quedó (vuelve como interrumpido) y se esperan las escrituras.
        for ejecucion in self._runs.values():
            if ejecucion.estado == EstadoRun.EN_CURSO and ejecucion.eventos:
                self._programar_guardado(ejecucion)
        await asyncio.gather(*list(self._guardados), return_exceptions=True)


@lru_cache(maxsize=1)
def obtener_registro_runs() -> RegistroRuns:
    """Dependencia de FastAPI: el registro único del proceso (las pruebas la reemplazan)."""
    from app.almacen import crear_almacen
    from app.runs.orquestador_real import reanudar_aprobacion  # aquí y no arriba: el orquestador importa este módulo

    registro = RegistroRuns(config.MAX_RUNS_ACTIVOS, config.MAX_RUNS_CONSERVADOS, crear_almacen(),
                            config.MAX_RUNS_EN_FILA)
    registro.al_reanudar = reanudar_aprobacion
    return registro


def esperaba_aprobacion(eventos: list[dict]) -> bool:
    """Pidió la aprobación y todavía nadie decidió ni se cerró (puede haber re-verificaciones después)."""
    tipos = {e.get("tipo") for e in eventos}
    return "aprobacion_solicitada" in tipos and not tipos & {"aprobada", "rechazada", "run_finalizada"}


def _desde_guardado(datos: dict, reanudar: bool = False) -> Ejecucion:
    """Una ejecución de solo lectura a partir de lo guardado. Si quedó abierta, vuelve como interrumpida, salvo
    que esperara la aprobación y se pueda `reanudar`: entonces queda en curso y marcada como `reanudada`."""
    try:
        resolucion = Resolucion(**datos["resolucion"]) if datos.get("resolucion") else None
    except TypeError:  # un run.json de otra forma: no se arriesga una decisión contra límites equivocados
        resolucion = None
    ejecucion = Ejecucion(datos["run_id"], datos.get("entrada") or {}, resolucion, datos.get("origen", "real"))
    ejecucion.eventos = list(datos.get("eventos") or [])
    ejecucion.dueno = datos.get("dueno") or "local"  # SD1c: los de antes de las cuentas no lo guardaban
    ejecucion.ajustes = dict(datos.get("ajustes") or {})
    ejecucion.material = datos.get("material")
    ejecucion.rondas_reverif = int(datos.get("rondas_reverif") or 0)  # el tope de re-verificaciones sigue valiendo
    ejecucion._imagenes = dict(datos.get("imagenes_datos") or {})
    ejecucion.imagenes_guardadas = set(ejecucion._imagenes)
    try:
        estado = EstadoRun(datos.get("estado"))
    except ValueError:
        estado = EstadoRun.FALLIDA
    if estado == EstadoRun.EN_CURSO and reanudar and resolucion is not None and esperaba_aprobacion(ejecucion.eventos):
        ejecucion.reanudada = True  # sigue EN_CURSO: el registro lanza la espera de la decisión
    elif estado == EstadoRun.EN_CURSO:
        ejecucion.estado = EstadoRun.FALLIDA
        ejecucion.fallo = {"nombre": "run_error", "datos": {"motivos": [persistencia.MOTIVO_INTERRUMPIDO]}}
    else:
        ejecucion.estado = estado
        ejecucion.fallo = datos.get("fallo")
    return ejecucion
