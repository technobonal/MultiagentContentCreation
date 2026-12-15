"""PO1-c5 (c5-2) · El Reel que la persona pidió en el formulario se hace solo cuando aprueba la pieza.

Si la entrada trae `video {estilo, musica?}` y el run termina aprobado, el Director creativo arma el guion con ese
estilo y el MP4 se renderiza en segundo plano, sin pasar por la pestaña Video:
  guion → render (pct) → listo (url) | error (motivos)
- `musica.pista` pedida manda sobre la que elija el Director; sin música pedida, la elige él (DM1).
- El render comparte el turno de CPU con la pestaña Video (`TURNO_RENDER`) y el mismo nombre por huella: si la
  persona después pide ese mismo guion, recibe el archivo ya hecho.
- El estado vive en memoria (como los runs). Tras un reinicio, la primera consulta lo vuelve a lanzar y, si el MP4 de
  ese guion ya existía, no se renderiza de nuevo.
Sin LLM (modo relleno) no se lanza: la persona usa el guion automático de la pestaña Video.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Coroutine
from dataclasses import dataclass, field
from typing import Any

from app.agentes.cliente_llm import LLMError
from app.agentes.comun import AgenteError
from app.agentes.director_reel import CAMPO_DE_TIPO
from app.agentes.director_video import corregir_dato, dirigir_video, fotos_candidatas
from app.render.exportar import motivo_no_exportable
from app.runs.aprobacion import imagenes_vigentes, textos_vigentes
from app.video.guion import validar_guion
from app.video.render import TURNO_RENDER, RenderError, nombre_mp4, preparar_guion, renderizar, ruta_mp4, url_mp4

log = logging.getLogger(__name__)


@dataclass
class EstadoReel:
    estilo: str
    estado: str = "guion"  # guion | render | listo | error
    pct: int = 0
    url: str | None = None
    musica: str | None = None
    motivos: list[str] = field(default_factory=list)

    def como_dict(self) -> dict:
        return {"estado": self.estado, "estilo": self.estilo, "pct": self.pct, "url": self.url,
                "musica": self.musica, "motivos": list(self.motivos)}


_reels: dict[str, EstadoReel] = {}


def pedido_video(entrada: dict | None) -> dict | None:
    """El bloque `video` de la entrada, o None si la persona no pidió Reel."""
    video = (entrada or {}).get("video")
    return video if isinstance(video, dict) and video.get("estilo") else None


def marca_reel(entrada: dict | None) -> dict:
    """Campo `reel` de run_iniciada (PO1-c5): «principal» si pidió Reel solo, «extra» si lo sumó a la pieza."""
    pedido = pedido_video(entrada)
    if pedido is None:
        return {}
    return {"reel": "principal" if pedido.get("principal") else "extra", "reel_estilo": pedido["estilo"]}


def guion_del_reel(ejecucion: Any, textos: dict[tuple[int, str], str]) -> dict | None:
    """c5-8a · El guion del Director del Reel con los textos vigentes (si la persona editó una escena, manda su texto).
    None si no hay (otro tipo de run, o se reinició el servidor) o si la edición lo dejó inválido: entonces lo arma el
    Director del video desde los textos aprobados, como con Carrusel + Reel."""
    base = getattr(ejecucion, "guion_reel", None)
    if not base:
        return None
    escenas = []
    for i, escena in enumerate(base["escenas"], start=1):
        vigente = textos.get((i, CAMPO_DE_TIPO[escena["tipo"]]), escena["texto"]).strip()
        nueva = {**escena, "texto": vigente}
        if vigente != escena["texto"] and nueva.get("destacar") and nueva["destacar"] not in vigente:
            del nueva["destacar"]  # el destacado tiene que ser literal del texto
        escenas.append(corregir_dato(nueva) if nueva["tipo"] == "dato" else nueva)
    guion = {**base, "escenas": escenas}
    return None if validar_guion(guion) else guion


def estado_reel(run_id: str) -> EstadoReel | None:
    return _reels.get(run_id)


def _datos_run(eventos: list[dict]) -> tuple[str, str]:
    inicio = next((e["payload"] for e in eventos if e["tipo"] == "run_iniciada"), {})
    atribucion = ((inicio.get("fuente") or {}).get("atribucion") or "").strip()
    return inicio.get("idioma_salida") or "es", f"Fuente: {atribucion}" if atribucion else ""


def lanzar_reel(
    ejecucion: Any, cliente: Any, lanzar: Callable[[Coroutine], Any], **dependencias: Any,
) -> EstadoReel | None:
    """Lanza el Reel si corresponde (pedido, aprobado, con LLM y no lanzado ya). Devuelve su estado o None."""
    pedido = pedido_video(getattr(ejecucion, "entrada", None))
    run_id = ejecucion.run_id
    if pedido is None or cliente is None or motivo_no_exportable(ejecucion.eventos):
        return _reels.get(run_id)
    if run_id in _reels:
        return _reels[run_id]
    musica = (pedido.get("musica") or {}).get("pista")
    estado = _reels[run_id] = EstadoReel(estilo=pedido["estilo"], musica=musica)
    lanzar(producir_reel(ejecucion, cliente, estado, **dependencias))
    return estado


async def producir_reel(
    ejecucion: Any, cliente: Any, estado: EstadoReel, *,
    dirigir: Callable[..., Any] = dirigir_video, render: Callable[..., Any] = renderizar,
) -> None:
    """Guion del Director → MP4. Cualquier falla queda en `estado` (la persona sigue teniendo la pestaña Video)."""
    run_id, eventos = ejecucion.run_id, ejecucion.eventos
    try:
        textos = textos_vigentes(eventos)
        idioma, atribucion = _datos_run(eventos)
        fotos = fotos_candidatas(imagenes_vigentes(eventos), lambda ref: f"/api/runs/{run_id}/imagenes/{ref}")
        # c5-8a: con «Reel» solo, el guion ya lo escribió el Director del Reel (con las ediciones de la persona).
        guion = guion_del_reel(ejecucion, textos)
        if guion is None:
            r = await dirigir(cliente, textos, idioma=idioma, atribucion=atribucion,
                              estilo_pedido=estado.estilo, fotos=fotos)
            guion = dict(r.guion)
        if estado.musica:  # la música que eligió la persona manda
            guion["musica"] = {"pista": estado.musica}
        estado.musica = (guion.get("musica") or {}).get("pista")
        nombre = nombre_mp4(run_id, guion)
        salida = ruta_mp4(run_id, nombre)
        if not salida.is_file():
            preparado = preparar_guion(guion, run_id, textos, ejecucion.obtener_imagen)
            estado.estado = "render"
            async with TURNO_RENDER:
                temporal = salida.with_suffix(".parcial.mp4")
                salida.parent.mkdir(parents=True, exist_ok=True)
                await render(preparado, temporal, lambda pct: setattr(estado, "pct", pct))
                temporal.replace(salida)  # el archivo final solo existe completo
        estado.estado, estado.pct, estado.url = "listo", 100, url_mp4(run_id, nombre)
    except (AgenteError, LLMError) as exc:
        estado.estado, estado.motivos = "error", [getattr(exc, "mensaje", None) or str(exc)]
        log.warning("Reel automático de %s: el Director falló: %s", run_id, estado.motivos)
    except RenderError as exc:
        estado.estado, estado.motivos = "error", exc.motivos
        log.warning("Reel automático de %s: no se renderizó: %s", run_id, exc.motivos)
    except asyncio.CancelledError:
        _reels.pop(run_id, None)  # apagado: la próxima consulta lo vuelve a lanzar
        raise
    except Exception:  # noqa: BLE001 - el run ya está cerrado: se registra y se informa
        log.exception("Falló el Reel automático de %s", run_id)
        estado.estado, estado.motivos = "error", ["No se pudo hacer el Reel."]


async def finalizar_con_reel(corutina: Coroutine, ejecucion: Any, cliente: Any, lanzar: Callable[[Coroutine], Any]) -> None:
    """Corre el orquestador y, al terminar aprobado, lanza el Reel en otra tarea (no ocupa el turno del run)."""
    await corutina
    lanzar_reel(ejecucion, cliente, lanzar)
