"""RM1-d2 · El Director creativo arma el guion del video y la interfaz lo ve trabajar en vivo.

`POST /api/runs/{id}/video/guion` responde en NDJSON (una línea JSON por mensaje) mientras el Director piensa:
  {"tipo": "inicio", "roles": [...]}          los 6 roles que va a anotar (la interfaz dibuja un chip por rol)
  {"tipo": "rol", "rol": "...", "nota": "..."}  señal REAL: el modelo terminó de anotar ese rol (streaming)
  {"tipo": "guion", "guion": {...}, "roles": [[rol, nota], ...], "modelo": "..."}   guion ya validado
  {"tipo": "error", "motivos": ["..."]}       la interfaz se queda con el guion automático (sin LLM)

Es un solo agente y una sola llamada: los chips muestran sus especialidades, no agentes distintos.
Los rechazos previos (sin run, modo relleno, run no exportable, ya hay uno en curso, tope agotado) son JSON normal.
"""

import asyncio
import json
import logging
from collections.abc import AsyncIterator
from functools import partial

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse

from app import config
from app.agentes.cliente_llm import LLMError
from app.agentes.comun import AgenteError
from app.agentes.director_video import ESTILOS, ROLES, dirigir_video, fotos_candidatas
from app.api.rutas import _del_usuario, _mios, _rechazo, obtener_contexto
from app.render.exportar import es_poster, motivo_no_exportable
from app.moldes import unir_textos
from app.runs.aprobacion import imagenes_vigentes
from app.runs.ajustes import textos_finales
from app.cuentas import carpeta_fuentes_de
from app.runs.fotos_reel_pedido import pdf_del_run, preparar, validar_pedido
from app.runs.contexto_real import ContextoReal
from app.runs.metricas import leer_metricas
from app.runs.mis_carruseles import listar as listar_carruseles
from app.runs.registro import RegistroRuns, obtener_registro_runs
from app.video.reel_auto import (
    SinReintentos, anotar_hecho, con_firma, es_reel_principal, lanzar_reel, publicacion_de, recuperar_reel, reintentar_reel,
    reintentos_restantes,
)
from app.video.reel_guardado import fotos_en_uso
from app.video.archivo import buscar_mp4, por_vencer, publicar_mp4, vence, ya_renderizado
from app.video.render import (
    HUELLA, NOMBRE_MP4, TURNO_RENDER, RenderError, leer_avisos, nombre_mp4, preparar_guion, renderizar, ruta_mp4, url_mp4,
)

log = logging.getLogger(__name__)

router_video = APIRouter(prefix="/api")

# Estado en memoria (como los runs): pedidos en curso y cuántos guiones pidió cada run.
_en_curso: set[str] = set()
_pedidos: dict[str, int] = {}


def _linea(dato: dict) -> bytes:
    return (json.dumps(dato, ensure_ascii=False) + "\n").encode("utf-8")


def _datos_run(eventos: list[dict]) -> tuple[str, str]:
    """Idioma y atribución («Fuente: X») del run, desde run_iniciada."""
    inicio = next((e["payload"] for e in eventos if e["tipo"] == "run_iniciada"), {})
    atribucion = ((inicio.get("fuente") or {}).get("atribucion") or "").strip()
    return inicio.get("idioma_salida") or "es", f"Fuente: {atribucion}" if atribucion else ""


@router_video.post("/runs/{run_id}/video/guion")
async def pedir_guion_video(
    run_id: str,
    request: Request,
    cuerpo: dict = Body(default_factory=dict),
    registro: RegistroRuns = Depends(obtener_registro_runs),
    contexto: ContextoReal | None = Depends(obtener_contexto),
):
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if contexto is None:
        return _rechazo(503, ["El Director creativo solo trabaja en modo real: usa el guion automático."])
    estilo = cuerpo.get("estilo")
    if estilo is not None and estilo not in ESTILOS:
        return _rechazo(422, [f"El estilo tiene que ser uno de {list(ESTILOS)}."])
    motivo = motivo_no_exportable(ejecucion.eventos)
    if motivo:
        return _rechazo(409, [motivo])
    if run_id in _en_curso:
        return _rechazo(409, ["El Director ya está armando el guion de este carrusel."])
    if _pedidos.get(run_id, 0) >= config.VIDEO_DIRECTOR_MAX:
        return _rechazo(409, [f"Ya pediste {config.VIDEO_DIRECTOR_MAX} guiones para este carrusel."])
    textos = unir_textos(textos_finales(ejecucion))  # «15» + «minutos» = una escena con sentido
    if not textos:
        return _rechazo(422, ["El carrusel no tiene textos aprobados."])
    idioma, atribucion = _datos_run(ejecucion.eventos)
    # Sin await entre las comprobaciones y estas marcas: dos pedidos a la vez no pasan los dos.
    _en_curso.add(run_id)
    _pedidos[run_id] = _pedidos.get(run_id, 0) + 1
    return StreamingResponse(
        _flujo(run_id, contexto, textos, idioma, atribucion, estilo, _fotos_del_run(run_id, ejecucion.eventos),
              "poster" if es_poster(ejecucion.eventos) else "carrusel", publicacion_de(getattr(ejecucion, "entrada", None))),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


def _fotos_del_run(run_id: str, eventos: list[dict]):
    """F2 · Las fotos del carrusel que el Director puede elegir, con la ruta real del run."""
    return fotos_candidatas(imagenes_vigentes(eventos), lambda ref: f"/api/runs/{run_id}/imagenes/{ref}")


async def _flujo(run_id, contexto, textos, idioma, atribucion, estilo, fotos=(), pieza="carrusel", publicacion=None) -> AsyncIterator[bytes]:
    cola: asyncio.Queue[dict] = asyncio.Queue()

    async def trabajar() -> None:
        try:
            r = await dirigir_video(
                contexto.cliente, textos, idioma=idioma, atribucion=atribucion, estilo_pedido=estilo, fotos=fotos,
                pieza=pieza, publicacion=publicacion,
                al_rol=lambda rol, nota: cola.put_nowait({"tipo": "rol", "rol": rol, "nota": nota}),
                # VL1: cada escena apenas el modelo la cierra, para que el video se arme en vivo.
                al_escena=lambda i, escena: cola.put_nowait({"tipo": "escena", "indice": i, "escena": escena}),
                # DM1: la música apenas la elige (la mesa la muestra antes del cierre).
                al_musica=lambda pista: cola.put_nowait({"tipo": "musica", "pista": pista}),
            )
            cola.put_nowait({"tipo": "guion", "guion": r.guion, "roles": [list(x) for x in r.roles], "modelo": r.modelo})
        except (AgenteError, LLMError) as exc:
            cola.put_nowait({"tipo": "error", "motivos": [getattr(exc, "mensaje", None) or str(exc)]})
        except Exception:  # noqa: BLE001 - un error inesperado no puede dejar la conexión colgada
            cola.put_nowait({"tipo": "error", "motivos": ["El Director no pudo armar el guion."]})
            raise

    tarea = asyncio.create_task(trabajar())
    try:
        yield _linea({"tipo": "inicio", "roles": list(ROLES)})
        while True:
            dato = await cola.get()
            yield _linea(dato)
            if dato["tipo"] in ("guion", "error"):
                break
    finally:
        if not tarea.done():  # la persona cerró la conexión: no se sigue gastando cupo
            tarea.cancel()
        _en_curso.discard(run_id)


# ---------------------------------------------------------------- RV3k · fotos del Reel pedido después

_preparando_fotos: set[str] = set()


@router_video.get("/runs/{run_id}/video/fotos")
async def opciones_de_fotos(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Qué fotos se pueden usar en el Reel de esta pieza: si su fuente es un PDF que sigue guardado, y con qué licencia."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    carpeta = await asyncio.to_thread(carpeta_fuentes_de, ejecucion.dueno)
    fuente = (ejecucion.entrada or {}).get("fuente", {})
    return {"pdf": pdf_del_run(ejecucion, carpeta) is not None, "licencia": fuente.get("licencia_fotos") or ""}


@router_video.post("/runs/{run_id}/video/fotos")
async def preparar_fotos_del_reel(
    run_id: str,
    request: Request,
    cuerpo: dict = Body(default_factory=dict),
    registro: RegistroRuns = Depends(obtener_registro_runs),
):
    """Recorta las fotos elegidas (del PDF o propias) para las escenas del Reel: `{"fotos": {"1": {src, alt}, …}}`."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if motivo := motivo_no_exportable(ejecucion.eventos):
        return _rechazo(409, [motivo])
    if run_id in _preparando_fotos:
        return _rechazo(409, ["Ya se están preparando las fotos de este Reel."])
    _preparando_fotos.add(run_id)  # sin await desde la comprobación: dos pedidos a la vez no pasan los dos
    try:
        carpeta = await asyncio.to_thread(carpeta_fuentes_de, ejecucion.dueno)
        if motivos := validar_pedido(cuerpo, ejecucion, carpeta):
            return _rechazo(422, motivos)
        fotos = await preparar(ejecucion, cuerpo, carpeta, en_uso=fotos_en_uso(ejecucion))
    except (OSError, ValueError) as exc:  # una foto dañada o un PDF que no se puede abrir
        log.warning("Run %s: no se pudieron preparar las fotos del Reel (%s): %s", run_id, type(exc).__name__, exc)
        return _rechazo(422, ["No se pudieron preparar las fotos. Prueba con otras."])
    finally:
        _preparando_fotos.discard(run_id)
    if not fotos:
        return _rechazo(422, ["No encontramos fotos que sirvan en el PDF. Usa las tuyas o elige «Sin fotos»."])
    return {"fotos": fotos}


# ---------------------------------------------------------------- RM1-e · descargar el MP4

_renders: dict[str, int] = {}


@router_video.post("/runs/{run_id}/video/mp4")
async def renderizar_mp4(
    run_id: str,
    request: Request,
    cuerpo: dict = Body(default_factory=dict),
    registro: RegistroRuns = Depends(obtener_registro_runs),
):
    """Renderiza el guion que la persona ve (NDJSON: `espera` → `progreso` → `listo` con la URL, o `error`).

    El mismo guion (misma huella) no se vuelve a renderizar: se entrega el archivo que ya existe.
    """
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    motivo = motivo_no_exportable(ejecucion.eventos)
    if motivo:
        return _rechazo(409, [motivo])
    # E4-3: la firma la pone el servidor (también si el navegador tiene abierta una versión vieja o mandó otra).
    pedido = con_firma(cuerpo["guion"], ejecucion) if isinstance(cuerpo.get("guion"), dict) else None
    try:
        guion = preparar_guion(pedido, run_id, unir_textos(textos_finales(ejecucion)), ejecucion.obtener_imagen)
    except RenderError as exc:
        return _rechazo(422, exc.motivos)
    nombre = nombre_mp4(run_id, pedido)
    url = url_mp4(run_id, nombre)
    if hecho := await ya_renderizado(run_id, nombre):
        cuando = await vence(run_id, nombre)
        await anotar_hecho(ejecucion, pedido, nombre, cuando)
        return StreamingResponse(iter([_linea({"tipo": "listo", "url": url, "avisos": leer_avisos(hecho), "vence": cuando})]), media_type="application/x-ndjson")
    if _renders.get(run_id, 0) >= config.VIDEO_RENDER_MAX:
        return _rechazo(409, [f"Ya renderizaste {config.VIDEO_RENDER_MAX} videos de este carrusel."])
    _renders[run_id] = _renders.get(run_id, 0) + 1
    return StreamingResponse(
        _flujo_render(guion, ruta_mp4(run_id, nombre), url, partial(anotar_hecho, ejecucion, pedido, nombre)),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )


async def _flujo_render(guion: dict, salida, url: str, anotar) -> AsyncIterator[bytes]:
    cola: asyncio.Queue[dict] = asyncio.Queue()

    async def trabajar() -> None:
        try:
            async with TURNO_RENDER:
                if hecho := await ya_renderizado(salida.parent.name, salida.name):
                    avisos = leer_avisos(hecho)  # RV8: lo terminó el servidor mientras esperaba el turno
                else:
                    cola.put_nowait({"tipo": "progreso", "pct": 0})
                    temporal = salida.with_suffix(".parcial.mp4")
                    avisos = await renderizar(guion, temporal, lambda pct: cola.put_nowait({"tipo": "progreso", "pct": pct}))
                    await publicar_mp4(temporal, salida, avisos)
            cuando = await vence(salida.parent.name, salida.name)
            await anotar(cuando)
            cola.put_nowait({"tipo": "listo", "url": url, "avisos": avisos, "vence": cuando})
        except RenderError as exc:
            cola.put_nowait({"tipo": "error", "motivos": exc.motivos})
        except Exception:  # noqa: BLE001 - un error inesperado no puede dejar la conexión colgada
            cola.put_nowait({"tipo": "error", "motivos": ["No se pudo renderizar el video."]})
            raise

    if TURNO_RENDER.locked():
        yield _linea({"tipo": "espera"})
    tarea = asyncio.create_task(trabajar())
    try:
        while True:
            dato = await cola.get()
            yield _linea(dato)
            if dato["tipo"] in ("listo", "error"):
                break
    finally:
        if not tarea.done():
            tarea.cancel()


@router_video.get("/runs/{run_id}/video/mp4/{nombre}")
async def descargar_mp4(run_id: str, nombre: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Entrega un MP4 ya renderizado de este run (solo a su dueño)."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None or nombre != NOMBRE_MP4.format(run=run_id, huella=nombre[-16:-4]) or not HUELLA.fullmatch(nombre[-16:-4]):
        raise HTTPException(status_code=404, detail="No existe ese video")
    ruta = await buscar_mp4(run_id, nombre)
    if ruta is None:
        raise HTTPException(status_code=404, detail="No existe ese video")
    return FileResponse(ruta, media_type="video/mp4", filename=nombre, headers={"Cache-Control": "private, no-store"})


@router_video.get("/videos/por-vencer")
async def videos_por_vencer(request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Los videos de quien pide que se borran pronto, para avisarle en la pantalla de inicio."""
    metricas = _mios(await asyncio.to_thread(leer_metricas, config.METRICAS_ARCHIVO), request)
    fuentes = {c["run_id"]: c.get("fuente") for c in listar_carruseles(metricas, _mios(registro.en_memoria(), request), tope=None)}
    videos = await asyncio.to_thread(por_vencer, set(fuentes))
    return {"dias": config.VIDEOS_DIAS, "videos": [
        {"run_id": v["run_id"], "fuente": fuentes[v["run_id"]], "vence": v["vence"], "url": url_mp4(v["run_id"], v["nombre"])}
        for v in videos]}


@router_video.get("/runs/{run_id}/video/auto")
async def estado_reel_auto(
    run_id: str,
    request: Request,
    registro: RegistroRuns = Depends(obtener_registro_runs),
    contexto: ContextoReal | None = Depends(obtener_contexto),
):
    """PO1-c5 · Cómo va el Reel de esta pieza (solo «Reel» solo se hace por su cuenta): `ninguno` | `guion` | `render` (pct) | `listo` (url) | `error`.

    Si el run está aprobado y el Reel no está en memoria (reinicio), esta consulta lo vuelve a lanzar.
    """
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not es_reel_principal(ejecucion.entrada):  # RV4: no se hace solo; se muestra el que la persona ya armó
        hecho = await recuperar_reel(ejecucion)
        return hecho.como_dict() | {"principal": False} if hecho else {"estado": "ninguno"}
    return _respuesta_reel(ejecucion, lanzar_reel(ejecucion, contexto.cliente if contexto else None,
                                                  partial(registro.lanzar, ejecucion=ejecucion)))


def _respuesta_reel(ejecucion, estado) -> dict:
    if estado is None:
        motivo = motivo_no_exportable(ejecucion.eventos) or "El Reel automático necesita el modo real."
        return {"estado": "ninguno", "principal": True, "motivos": [motivo]}
    return estado.como_dict() | {"principal": True, "reintentos": reintentos_restantes(ejecucion.run_id)}


@router_video.post("/runs/{run_id}/video/auto/reintentar")
async def reintentar_reel_auto(
    run_id: str,
    request: Request,
    registro: RegistroRuns = Depends(obtener_registro_runs),
    contexto: ContextoReal | None = Depends(obtener_contexto),
):
    """Pantalla de descarga · «↻ Reintentar»: vuelve a hacer el Reel que falló (hasta 3 veces por run).
    Si no está en error no relanza nada (devuelve cómo va): un doble clic no gasta dos renders."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not es_reel_principal(ejecucion.entrada):
        return _rechazo(409, ["El Reel de esta pieza se arma en la pestaña «Video para Reels»."])
    try:
        estado = reintentar_reel(ejecucion, contexto.cliente if contexto else None,
                                                  partial(registro.lanzar, ejecucion=ejecucion))
    except SinReintentos:
        return _rechazo(429, ["Ya se reintentó 3 veces. Prueba armarlo con el Director."])
    return _respuesta_reel(ejecucion, estado)
