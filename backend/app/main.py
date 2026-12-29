"""Punto de entrada de FastAPI. Arranque: uvicorn app.main:app --reload --port 8000

IMPORTANTE: las ejecuciones viven en la memoria del proceso, así que en producción se usa UN solo worker
(sin --workers N). Al reiniciar el servidor se pierden y el lienzo recibe un 404 visible.

Modo de ejecución (variable MODO_RUN): "relleno" (simulado, por defecto) o "real" (agentes con Groq).
La decisión se toma UNA sola vez, al arrancar: app.state.contexto es None en relleno y el contexto real
(cliente Groq + kit de marca) en modo real. Las rutas solo miran si hay contexto.
"""

import asyncio
import logging
from functools import partial
from pathlib import Path
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from app import config
from app.almacen import AlmacenError
from app.runs.bitacora import precargar
from app.runs.metricas import leer_metricas
from app.api.rutas import router
from app.api.video import router_video
from app.api.admin import router_admin
from app.api.cuenta import router_cuenta
from app.api.sesion import router_sesion, usuario_actual
from app.runs.contexto_real import construir_contexto
from app.runs.registro import obtener_registro_runs
from app.correo.vencimientos import avisar_vencimientos
from app.video.archivo import mantenimiento
from app.video.render import RESIDENTE


def _configurar_log() -> None:
    """Muestra los mensajes de `app.*` desde LOG_NIVEL (INFO por defecto): ahí van los tiempos por etapa del run.

    Uvicorn solo configura sus propios loggers; sin esto los INFO del backend se perdían y no se podía medir.
    """
    raiz = logging.getLogger("app")
    raiz.setLevel(config.LOG_NIVEL)
    if not raiz.handlers:
        manejador = logging.StreamHandler()
        manejador.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s", "%H:%M:%S"))
        raiz.addHandler(manejador)


_configurar_log()


async def _adelantar(app: FastAPI) -> None:
    """Lo que conviene tener listo antes de que entre alguien: las métricas y las piezas que esperan una decisión."""
    try:
        await asyncio.to_thread(precargar)
        registro = app.dependency_overrides.get(obtener_registro_runs, obtener_registro_runs)()
        if getattr(registro, "al_reanudar", None) is not None:
            metricas = await asyncio.to_thread(leer_metricas, config.METRICAS_ARCHIVO)
            await registro.retomar_pendientes({m.get("run_id") for m in metricas})
    except Exception as exc:  # es un adelanto: si falla, todo se lee cuando alguien lo pida
        logging.getLogger(__name__).warning("No se pudo adelantar la lectura del arranque: %s", exc)


@asynccontextmanager
async def ciclo_de_vida(app: FastAPI):
    """Al arrancar prepara el contexto real (si aplica); al apagar cancela las ejecuciones y cierra el cliente."""
    contexto = None
    # Solo en modo real hace falta el contexto; si falta la clave de Groq o el kit, el arranque falla aquí.
    if config.MODO_RUN == "real":
        contexto = construir_contexto()
    app.state.contexto = contexto  # None = modo relleno
    if contexto is not None:
        # Un run que esperaba la decisión y vuelve tras un reinicio rearma su revisor y su corrector con este contexto.
        from app.runs.orquestador_real import reanudar_aprobacion

        reg = app.dependency_overrides.get(obtener_registro_runs, obtener_registro_runs)()
        if getattr(reg, "al_reanudar", None) is not None:
            reg.al_reanudar = partial(reanudar_aprobacion, contexto=contexto)

    from app import correo

    if (aviso := correo.aviso_sin_url_publica()) is not None:
        logging.getLogger(__name__).warning(aviso)
    limpieza = asyncio.create_task(mantenimiento(ademas=(avisar_vencimientos,)))  # videos vencidos y copias temporales (solo con OCI)
    adelanto = asyncio.create_task(_adelantar(app))  # sin esperarlo: el servidor atiende desde ya
    try:
        yield
    finally:
        limpieza.cancel()
        adelanto.cancel()
        await RESIDENTE.cerrar()  # R3: el Node residente del render (y su Chrome) no queda huérfano
        # Si una prueba reemplazó el registro con dependency_overrides, se cancela ese y no el real.
        registro = app.dependency_overrides.get(obtener_registro_runs, obtener_registro_runs)()
        try:
            # Primero se cancelan las ejecuciones: así ninguna usa el cliente HTTP después de cerrarlo.
            await registro.cancelar_todo()
        finally:
            # El cliente se cierra siempre, aunque la cancelación haya fallado.
            if contexto is not None:
                await contexto.cerrar()
            # Ya cerrado, el contexto no debe quedar en app.state (si no, otra arrancada de la misma app lo reutilizaría).
            app.state.contexto = None


def montar_frontend(aplicacion: FastAPI, carpeta: Path) -> bool:
    """Sirve la página compilada (S1: un solo proceso en localhost:8000). Devuelve si la montó.

    No se monta un StaticFiles en «/»: taparía las rutas de la API (un GET a una ruta que solo acepta POST
    daría 404 en vez de 405). Se monta cada carpeta de la página en su prefijo y cada archivo suelto como
    una ruta GET; «/» devuelve index.html. Sin la carpeta (desarrollo con Vite), no hace nada.
    """
    if not (carpeta / "index.html").is_file():
        return False
    for hijo in sorted(carpeta.iterdir()):
        if hijo.is_dir():
            # `assets/` lleva huella en el nombre (puede quedar en caché); el resto (plantillas, tipografías) se revalida.
            clase = StaticFiles if hijo.name == "assets" else _EstaticosRevalidados
            aplicacion.mount(f"/{hijo.name}", clase(directory=hijo), name=f"frontend-{hijo.name}")
        elif hijo.is_file():
            ruta = "/" if hijo.name == "index.html" else f"/{hijo.name}"
            aplicacion.add_api_route(ruta, _servir(hijo), methods=["GET"], include_in_schema=False)
    return True


class _EstaticosRevalidados(StaticFiles):
    """StaticFiles con `Cache-Control: no-cache`: al cambiar una plantilla, el navegador la toma sin Ctrl+F5
    (revalida con ETag y, si no cambió, recibe un 304). Antes una plantilla vieja quedaba días en caché."""

    def file_response(self, *args, **kwargs):
        respuesta = super().file_response(*args, **kwargs)
        respuesta.headers["Cache-Control"] = "no-cache"
        return respuesta


def _servir(archivo: Path):
    """Ruta GET que devuelve un archivo fijo de la página."""

    # Los archivos sueltos de la raíz (index.html y similares) no llevan huella: se revalidan siempre.
    cabeceras = {"Cache-Control": "no-cache"}

    async def servir() -> FileResponse:
        return FileResponse(archivo, headers=cabeceras)

    return servir

app = FastAPI(title="MultiagentContentCreation API", lifespan=ciclo_de_vida)

# CORS solo si se configuró CORS_ORIGENES; en desarrollo basta el proxy de Vite.
if config.CORS_ORIGENES:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.CORS_ORIGENES,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],  # POST inicia ejecuciones; PATCH edita el perfil; DELETE cierra la sesión
        allow_headers=["Last-Event-ID", "Content-Type"],  # Content-Type: el POST envía JSON
    )

# SD1b: la sesión queda libre; el resto de /api pide `usuario_actual` (con CUENTAS=0 es el usuario «local»).


@app.exception_handler(AlmacenError)
async def almacen_caido(_: Request, exc: AlmacenError) -> JSONResponse:
    """La nube (o el disco) no respondió: se dice eso, no «no existe» ni un error técnico."""
    logging.getLogger(__name__).error("Almacén: %s", exc)
    return JSONResponse({"detail": "No pudimos llegar a tus datos guardados. No se perdió nada: prueba de nuevo en un minuto."}, 503)


app.include_router(router_sesion)
app.include_router(router_cuenta)  # SD1e: «Mi cuenta» (protegida por su propia dependencia)
app.include_router(router_admin)  # solo el dueño de la plataforma
app.include_router(router, dependencies=[Depends(usuario_actual)])
app.include_router(router_video, dependencies=[Depends(usuario_actual)])  # RM1-d2: Director de video
montar_frontend(app, config.FRONTEND_DIST)
