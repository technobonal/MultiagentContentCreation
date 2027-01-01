"""RM1-e · Render del video a MP4 con Remotion (Node), a partir de un guion que manda el navegador.

El navegador manda el guion que la persona está viendo (automático o del Director). Antes de gastar CPU se
comprueba que sea fiel al carrusel aprobado, porque el servidor no confía en lo que llega:
  - cumple el contrato y sus reglas cruzadas (`validar_guion`);
  - cada texto es un texto vigente del lienzo (o, en el cierre, un CTA del catálogo fijo);
  - cada foto es una imagen de ESTE run.
Las fotos viajan al render como data URL (los bytes del run): Chrome sin ventana no necesita la sesión.
Node escribe una línea JSON por avance; acá se reenvían al llamador.
R3: se usa un Node residente (Chrome y bundle ya abiertos, `render-residente.mjs`); si no arranca o se cae, el
render se hace con el proceso de un solo uso de siempre (`render-guion.mjs`). `RENDER_RESIDENTE=0` lo apaga.
"""

import asyncio
import base64
import hashlib
import json
import logging
import re
import subprocess
import os
import tempfile
import uuid
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from app import config
from app.agentes.director_video import CATALOGO_CTA, CTA_ANTERIORES
from app.video.guion import validar_guion

RAIZ = Path(__file__).resolve().parents[3]
SCRIPT_RENDER = RAIZ / "video" / "scripts" / "render-guion.mjs"
SCRIPT_RESIDENTE = RAIZ / "video" / "scripts" / "render-residente.mjs"
_SRC = re.compile(r"^/api/runs/(?P<run>[^/]+)/imagenes/(?P<ref>[a-z0-9_-]{1,40})$")

# Un render a la vez en todo el servidor (CPU): el de la pestaña Video y el automático (PO1-c5) comparten el turno.
TURNO_RENDER = asyncio.Semaphore(1)
NOMBRE_MP4 = "video-{run}-{huella}.mp4"
HUELLA = re.compile(r"[0-9a-f]{12}")
# Cambia cuando cambia cómo se codifica el MP4 (render-guion.mjs): un guion ya renderizado se vuelve a hacer.
# v2 (2026-12-14): CRF 20 + slow, ~40 % menos peso.
# v3 (2026-12-21): estilos corregidos por el QA (textos cortados, decimales): los MP4 viejos no se reusan.
# v4 (2026-12-21): miles como están escritos (12.500) y textos que se corrigen solos antes del MP4.
VERSION_RENDER = "v4:"

_log = logging.getLogger(__name__)


def _causa(error: str) -> str:
    """La línea que explica la falla: la de «Error:» si la hay (no el «Node.js vX» con que Node cierra)."""
    lineas = [l.strip() for l in error.strip().splitlines() if l.strip()]
    for linea in reversed(lineas):
        if "Error" in linea and not linea.startswith("at "):
            return linea
    return next((l for l in reversed(lineas) if not l.startswith("Node.js")), "")


def _sin_punto_cero(v: Any) -> Any:
    """4.0 y 4 son el mismo número: el navegador devuelve «4» y la huella tiene que dar igual."""
    if isinstance(v, dict):
        return {k: _sin_punto_cero(x) for k, x in v.items()}
    if isinstance(v, list):
        return [_sin_punto_cero(x) for x in v]
    return int(v) if isinstance(v, float) and v.is_integer() else v


def nombre_mp4(run_id: str, guion: dict) -> str:
    """Nombre del MP4 de este guion: el mismo guion (antes de preparar las fotos) da el mismo archivo."""
    firma = VERSION_RENDER + json.dumps(_sin_punto_cero(guion), sort_keys=True, ensure_ascii=False)
    return NOMBRE_MP4.format(run=run_id, huella=hashlib.sha256(firma.encode()).hexdigest()[:12])


def ruta_mp4(run_id: str, nombre: str) -> Path:
    carpeta = config.VIDEOS_TEMP_DIR if config.ALMACEN == "oci" else config.VIDEOS_DIR
    return carpeta / run_id / nombre


def url_mp4(run_id: str, nombre: str) -> str:
    return f"/api/runs/{run_id}/video/mp4/{nombre}"


# Revisión previa al MP4 (video/scripts/revisar.mjs): qué decirle a la persona por cada tipo de fallo.
_AVISOS = {
    "falta_texto": "hay texto que no se llega a leer completo",
    "fuera_del_cuadro": "hay texto que se sale de la pantalla",
    "encimado": "hay textos encimados",
    "numero_distinto": "el número grande no coincide con el del texto",
}
# Los que puede sugerir la revisión (ESTILOS_AMPLIOS de revisar.mjs), con el nombre que ve la persona.
NOMBRES_ESTILO = {"poster_plano": "Póster plano", "tipografia_cinetica": "Tipografía cinética", "cristal": "Cristal líquido"}
SIN_REVISAR = "No se pudo revisar el Reel antes de armarlo: míralo completo antes de publicarlo."


def avisos_de_revision(dato: Mapping[str, Any]) -> list[str]:
    """Los avisos (en palabras, sin repetir) del mensaje `revision` de Node. Lista vacía = todo bien."""
    if dato.get("error") or not isinstance(dato.get("fallos"), list):
        _log.warning("No se pudo revisar el Reel: %s", dato.get("error"))
        return [SIN_REVISAR]
    if dato["fallos"]:
        _log.warning("Revisión del Reel: %s", json.dumps(dato["fallos"], ensure_ascii=False))
    avisos = [f"Escena {f.get('escena')}: {_AVISOS.get(f.get('tipo'), 'hay algo para revisar')}." for f in dato["fallos"]]
    sugerido = NOMBRES_ESTILO.get(dato.get("sugerido"))
    if avisos and sugerido:
        avisos.append(f"Con el estilo «{sugerido}» este mismo Reel queda bien: si quieres, cámbialo y vuelve a armarlo.")
    return list(dict.fromkeys(avisos))


def motivos_de_bloqueo(dato: Mapping[str, Any]) -> list[str]:
    """Por qué no hay MP4: el número grande de una escena no es el de su texto (mensaje `bloqueado` de Node)."""
    _log.warning("Reel bloqueado por dato falso: %s", json.dumps(dato.get("fallos"), ensure_ascii=False))
    escenas = dict.fromkeys(f.get("escena") for f in dato.get("fallos") or [])
    return [
        f"Escena {e}: {_AVISOS['numero_distinto']}. No armamos el video para que no salga un dato falso: "
        "revisa ese número o genera el guion de nuevo." for e in escenas
    ] or ["El número grande no coincide con el del texto: no armamos el video."]


def ruta_avisos(mp4: Path) -> Path:
    return mp4.with_suffix(".avisos.json")


def guardar_avisos(mp4: Path, avisos: list[str]) -> None:
    """Junto al MP4: si se vuelve a pedir el mismo video, los avisos siguen estando."""
    ruta_avisos(mp4).write_text(json.dumps(avisos, ensure_ascii=False), encoding="utf-8")


def leer_avisos(mp4: Path) -> list[str]:
    try:
        return list(json.loads(ruta_avisos(mp4).read_text(encoding="utf-8")))
    except (OSError, ValueError):
        return []


class RenderError(Exception):
    def __init__(self, motivos: list[str]):
        super().__init__("; ".join(motivos))
        self.motivos = motivos


def referencia_de_imagen(src: str, run_id: str) -> str | None:
    """La referencia de una foto de este run a partir de su ruta, o None si no es de este run."""
    m = _SRC.match(src)
    return m["ref"] if m and m["run"] == run_id else None


def preparar_guion(
    guion: Any,
    run_id: str,
    textos: Mapping[tuple[int, str], str],
    obtener_imagen: Callable[[str], tuple[bytes, str] | None],
) -> dict:
    """Valida el guion contra el contrato y el carrusel, y devuelve una copia con las fotos como data URL."""
    if not isinstance(guion, dict):
        raise RenderError(["Falta el guion."])
    errores = validar_guion(guion)
    if errores:
        raise RenderError(errores)
    vigentes = {" ".join(t.split()) for t in textos.values() if t}
    catalogo = {cta for lista in CATALOGO_CTA.values() for cta in lista} | set(CTA_ANTERIORES)
    motivos: list[str] = []
    escenas = []
    for i, escena in enumerate(guion["escenas"], start=1):
        texto = " ".join(escena["texto"].split())
        if texto not in vigentes and not (escena["tipo"] == "cierre" and texto in catalogo):
            motivos.append(f"escena {i}: el texto no es uno de los textos aprobados del carrusel")
        nueva = dict(escena)
        if "imagen" in escena:
            m = _SRC.match(escena["imagen"]["src"])
            imagen = obtener_imagen(m["ref"]) if m and m["run"] == run_id else None
            if imagen is None:
                motivos.append(f"escena {i}: la foto no es de este carrusel")
            else:
                datos, mime = imagen
                url = f"data:{mime};base64,{base64.b64encode(datos).decode('ascii')}"
                nueva["imagen"] = {**escena["imagen"], "src": url}
        escenas.append(nueva)
    if motivos:
        raise RenderError(motivos)
    return {**_logo_incrustado(guion, run_id, obtener_imagen), "escenas": escenas}


def _logo_incrustado(guion: dict, run_id: str, obtener_imagen: Callable[[str], tuple[bytes, str] | None]) -> dict:
    """E4-3 · El logo de la firma como data URL. Si no es de este run o ya no está, el Reel sale sin logo."""
    logo = (guion.get("firma") or {}).get("logo")
    if not logo:
        return guion
    m = _SRC.match(logo["src"])
    imagen = obtener_imagen(m["ref"]) if m and m["run"] == run_id else None
    firma = {k: v for k, v in guion["firma"].items() if k != "logo"}
    if imagen is None:
        _log.warning("Run %s: el logo de la firma no está; el Reel sale sin logo", run_id)
    else:
        firma["logo"] = {**logo, "src": f"data:{imagen[1]};base64,{base64.b64encode(imagen[0]).decode('ascii')}"}
    return {**guion, "firma": firma}


class _ResidenteCaido(Exception):
    """El Node residente no arrancó o murió: el render se repite con el proceso de un solo uso."""


def _lanzar_node(*args: str, cwd: Path, stdin: int | None):
    return asyncio.create_subprocess_exec(
        *args,
        cwd=str(cwd),
        # Bajo pythonw (servidor sin consola) Windows le daba a Node una consola propia que se cerraba al unir
        # video y audio: Node moría con SIGHUP (código 129, al 90 %, sin mensaje). Con consola oculta, no.
        stdin=stdin,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )


class Residente:
    """R3 · Un Node que queda abierto entre renders (un trabajo a la vez: lo asegura TURNO_RENDER).

    Habla por líneas JSON con `id` (ver render-residente.mjs). Un lector reparte las líneas al trabajo en curso; si
    el proceso termina (se cayó o cerró por ocio), el trabajo en curso recibe «caído» y el próximo lo vuelve a lanzar.
    """

    def __init__(self, node: str = "node", script: Path = SCRIPT_RESIDENTE):
        self.node, self.script = node, script
        self._proceso: asyncio.subprocess.Process | None = None
        self._bucle: asyncio.AbstractEventLoop | None = None
        self._colas: dict[str, asyncio.Queue] = {}
        self._errores: list[str] = []
        self._tareas: set[asyncio.Task] = set()  # referencias a los lectores (si no, el recolector podría cortarlos)

    async def _asegurar(self) -> asyncio.subprocess.Process:
        bucle = asyncio.get_running_loop()
        if self._proceso is not None and self._proceso.returncode is None and self._bucle is bucle:
            return self._proceso
        try:
            proceso = await _lanzar_node(self.node, str(self.script), cwd=self.script.parent.parent, stdin=asyncio.subprocess.PIPE)
        except OSError as error:
            raise _ResidenteCaido(str(error)) from error
        self._proceso, self._bucle, self._errores = proceso, bucle, []
        for corutina in (self._leer(proceso), self._leer_errores(proceso)):
            tarea = asyncio.create_task(corutina)
            self._tareas.add(tarea)
            tarea.add_done_callback(self._tareas.discard)
        return proceso

    async def cerrar(self, espera: float = 5.0) -> None:
        """Al apagar el servidor: cierra stdin (Node cancela, cierra Chrome y sale) y, si no sale a tiempo, lo mata."""
        proceso, self._proceso = self._proceso, None
        if proceso is None or proceso.returncode is not None or self._bucle is not asyncio.get_running_loop():
            return
        if proceso.stdin is not None:
            proceso.stdin.close()
        try:
            await asyncio.wait_for(proceso.wait(), espera)
        except asyncio.TimeoutError:
            proceso.kill()
            await proceso.wait()

    async def _leer(self, proceso: asyncio.subprocess.Process) -> None:
        assert proceso.stdout is not None
        async for linea in proceso.stdout:
            try:
                dato = json.loads(linea)
            except json.JSONDecodeError:
                continue  # avisos de Remotion que no son nuestros
            cola = self._colas.get(dato.get("id", ""))
            if cola is not None:
                cola.put_nowait(dato)
        await proceso.wait()
        for cola in self._colas.values():
            cola.put_nowait({"tipo": "caido"})

    async def _leer_errores(self, proceso: asyncio.subprocess.Process) -> None:
        assert proceso.stderr is not None
        async for linea in proceso.stderr:  # leído siempre: si el búfer se llena, Node se traba
            self._errores = (self._errores + [linea.decode("utf-8", "replace").rstrip()])[-25:]

    async def renderizar(self, props: Path, salida: Path, al_progreso: Callable[[int], None]) -> list[str]:
        avisos = [SIN_REVISAR]  # hasta que llegue la revisión
        proceso = await self._asegurar()
        assert proceso.stdin is not None
        trabajo = uuid.uuid4().hex
        cola: asyncio.Queue = asyncio.Queue()
        self._colas[trabajo] = cola
        try:
            pedido = {"tipo": "render", "id": trabajo, "props": str(props), "salida": str(salida)}
            try:
                proceso.stdin.write((json.dumps(pedido, ensure_ascii=False) + "\n").encode())
                await proceso.stdin.drain()
            except (BrokenPipeError, ConnectionResetError) as error:
                raise _ResidenteCaido(str(error)) from error
            while True:
                dato = await cola.get()
                tipo = dato.get("tipo")
                if tipo == "progreso":
                    al_progreso(int(dato.get("pct", 0)))
                elif tipo == "medida":
                    _log.info("Render por fase (ms): %s", json.dumps(dato, ensure_ascii=False))  # R1
                elif tipo == "revision":
                    avisos = avisos_de_revision(dato)
                elif tipo == "bloqueado":
                    raise RenderError(motivos_de_bloqueo(dato))
                elif tipo == "listo":
                    return avisos
                elif tipo == "error":
                    mensaje = str(dato.get("mensaje", ""))
                    _log.warning("Render residente falló:\n%s", "\n".join(mensaje.strip().splitlines()[-25:]))
                    raise RenderError([f"No se pudo renderizar el video ({(_causa(mensaje) or 'sin detalle')[:200]})."])
                elif tipo == "caido":
                    raise _ResidenteCaido("\n".join(self._errores))
        except asyncio.CancelledError:
            # La persona se fue: el residente cancela ese render y sigue abierto para el próximo.
            if proceso.returncode is None and proceso.stdin is not None and not proceso.stdin.is_closing():
                proceso.stdin.write((json.dumps({"tipo": "cancelar", "id": trabajo}) + "\n").encode())
            raise
        finally:
            self._colas.pop(trabajo, None)


RESIDENTE = Residente()


async def renderizar(
    guion: dict, salida: Path, al_progreso: Callable[[int], None], *, node: str = "node", script: Path = SCRIPT_RENDER,
    residente: Residente | None = None,
) -> list[str]:
    """Corre el render en Node y avisa el porcentaje. Lanza RenderError si Node falla.

    Devuelve los avisos de la revisión previa (textos cortados, encimados…): [] si todo quedó bien.

    Con el script por defecto usa el Node residente (R3) y, si este no arranca o se cae, el de un solo uso.
    """
    salida.parent.mkdir(parents=True, exist_ok=True)
    if residente is None and script == SCRIPT_RENDER and os.environ.get("RENDER_RESIDENTE", "1") != "0":
        residente = RESIDENTE
    with tempfile.TemporaryDirectory() as tmp:
        props = Path(tmp) / "props.json"
        props.write_text(json.dumps({"guion": guion}, ensure_ascii=False), encoding="utf-8")
        if residente is not None:
            try:
                avisos = await residente.renderizar(props, salida, al_progreso)
                if salida.is_file():
                    return avisos
                _log.warning("El render residente terminó sin archivo: se repite con el de un solo uso.")
            except _ResidenteCaido as error:
                _log.warning("Render residente caído, se repite con el de un solo uso:\n%s", error)
        proceso = await _lanzar_node(node, str(script), str(props), str(salida), cwd=script.parent.parent, stdin=asyncio.subprocess.DEVNULL)
        listo, bloqueo = False, None
        avisos = [SIN_REVISAR]
        # stderr se lee en paralelo: si se llena su búfer mientras se lee stdout, Node se trabaría.
        assert proceso.stdout is not None and proceso.stderr is not None
        lectura_error = asyncio.create_task(proceso.stderr.read())
        try:
            async for linea in proceso.stdout:
                try:
                    dato = json.loads(linea)
                except json.JSONDecodeError:
                    continue  # avisos de Remotion que no son nuestros
                if dato.get("tipo") == "progreso":
                    al_progreso(int(dato.get("pct", 0)))
                elif dato.get("tipo") == "medida":
                    _log.info("Render por fase (ms): %s", json.dumps(dato, ensure_ascii=False))  # R1
                elif dato.get("tipo") == "revision":
                    avisos = avisos_de_revision(dato)
                elif dato.get("tipo") == "bloqueado":
                    bloqueo = motivos_de_bloqueo(dato)
                listo = listo or dato.get("tipo") == "listo"
            error = (await lectura_error).decode("utf-8", "replace")
            codigo = await proceso.wait()
        except asyncio.CancelledError:
            proceso.kill()  # la persona se fue: no se sigue gastando CPU
            lectura_error.cancel()
            await proceso.wait()
            raise
    if bloqueo:
        raise RenderError(bloqueo)
    if codigo != 0 or not listo or not salida.is_file():
        # La última línea de Node suele ser solo «Node.js vX»: la causa va al log del servidor, con su traza.
        _log.warning("Render de video falló (código %s):\n%s", codigo, "\n".join(error.strip().splitlines()[-25:]))
        ultima = _causa(error) or f"código {codigo}"
        raise RenderError([f"No se pudo renderizar el video ({ultima[:200]})."])
    return avisos
