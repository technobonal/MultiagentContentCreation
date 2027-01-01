"""PO1-c5 (c5-2) · El Reel que la persona pidió en el formulario se hace solo cuando aprueba la pieza.

RV4 (2027-01-01, pedido de Frank en run_b87af99e): solo con «Reel» solo. Con «Carrusel + Reel» o «Póster + Reel» lo arma la
persona en su pestaña; acá solo queda anotado el MP4 que hizo (`anotar_hecho`, `recuperar_reel`).

Si la entrada trae `video {estilo, musica?}` y el run termina aprobado, el Director creativo arma el guion con ese
estilo y el MP4 se renderiza en segundo plano, sin pasar por la pestaña Video:
  guion → render (pct) → listo (url) | error (motivos)
- `musica.pista` pedida manda sobre la que elija el Director; sin música pedida, la elige él (DM1).
- El render comparte el turno de CPU con la pestaña Video (`TURNO_RENDER`) y el mismo nombre por huella: si la
  persona después pide ese mismo guion, recibe el archivo ya hecho.
- El estado vive en memoria (como los runs). Tras un reinicio, la primera consulta lo vuelve a lanzar y, si el MP4 de
  ese guion ya existía, no se renderiza de nuevo.
Sin LLM (modo relleno) no se lanza: la persona usa el guion automático de la pestaña Video.

c5-8c · Con «Reel» solo, el MP4 se renderiza apenas el Director del Reel pide la aprobación (`lanzar_previa`), mientras
la persona lo mira. Al aprobar, si el guion es el mismo (no editó nada), ese render se adopta y la descarga sale al
instante; si editó una escena, se cancela y se renderiza el guion editado; si rechaza, se cancela.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Coroutine
from dataclasses import dataclass, field
from typing import Any

from app import config
from app.almacen import AlmacenError
from app.agentes.cliente_llm import LLMError
from app.agentes.comun import AgenteError
from app.agentes.director_reel import CAMPO_DE_TIPO
from app.agentes.director_video import corregir_dato, dirigir_video, fotos_candidatas
from app.render.exportar import es_poster, motivo_no_exportable
from app.runs.aprobacion import imagenes_vigentes
from app.runs.ajustes import textos_finales
from app.video.guion import validar_guion
from app.video.archivo import (
    anotar_reel, buscar_mp4, firma_reel, publicar_mp4, reel_anotado, vence, ya_renderizado, ya_vencio,
)
from app.video.render import (
    TURNO_RENDER, RenderError, leer_avisos, nombre_mp4, preparar_guion, renderizar, ruta_mp4, url_mp4,
)

log = logging.getLogger(__name__)


@dataclass
class EstadoReel:
    estilo: str
    estado: str = "guion"  # guion | render | listo | error | vencido (se borró a los VIDEOS_DIAS)
    pct: int = 0
    url: str | None = None
    musica: str | None = None
    motivos: list[str] = field(default_factory=list)
    avisos: list[str] = field(default_factory=list)  # lo que la revisión previa al MP4 vio para mirar
    vence: str | None = None  # cuándo se borra de la nube (ISO)

    def como_dict(self) -> dict:
        return {"estado": self.estado, "estilo": self.estilo, "pct": self.pct, "url": self.url,
                "musica": self.musica, "motivos": list(self.motivos), "avisos": list(self.avisos), "vence": self.vence}

    def vencer(self) -> None:
        self.estado, self.url, self.avisos = "vencido", None, []
        self.motivos = [f"Los videos se guardan {config.VIDEOS_DIAS} días y este ya se borró. Tus textos siguen aquí: puedes volver a hacerlo."]


_reels: dict[str, EstadoReel] = {}


@dataclass
class _Previa:
    """c5-8c · Un render lanzado al pedir la aprobación, antes de que la persona decida."""

    nombre: str  # el MP4 por huella del guion que se está renderizando
    estado: EstadoReel
    tarea: Any


_previas: dict[str, _Previa] = {}

# Pantalla de descarga · «Reintentar»: un Reel en error se puede volver a lanzar hasta 3 veces por run (cuida la CPU).
REINTENTOS_MAX = 3
_reintentos: dict[str, int] = {}


class SinReintentos(Exception):
    """Ya se reintentó REINTENTOS_MAX veces este Reel."""


def reintentos_restantes(run_id: str) -> int:
    return REINTENTOS_MAX - _reintentos.get(run_id, 0)


def pedido_video(entrada: dict | None) -> dict | None:
    """El bloque `video` de la entrada, o None si la persona no pidió Reel."""
    video = (entrada or {}).get("video")
    return video if isinstance(video, dict) and video.get("estilo") else None


def marca_reel(entrada: dict | None) -> dict:
    """Campo `reel` de run_iniciada (PO1-c5): «principal» si pidió Reel solo, «extra» si lo sumó a la pieza."""
    pedido = pedido_video(entrada)
    if pedido is None:
        return {}
    # R2: la letra pedida viaja también, para que el Reel en vivo y la pestaña de video se vean como el MP4.
    letra = {f"reel_{k}": pedido[k] for k in ("efecto", "efecto_en") if k in pedido}
    pista = (pedido.get("musica") or {}).get("pista")  # RV4: la música elegida, para armarlo después con ella
    return {"reel": "principal" if pedido.get("principal") else "extra", "reel_estilo": pedido["estilo"], **letra,
            **({"reel_pista": pista} if pista else {})}


def publicacion_de(entrada: dict | None) -> str | None:
    """R3 · El tipo de publicación elegido (tutorial, promoción…), o None."""
    return ((entrada or {}).get("destino") or {}).get("publicacion")


def _plantilla(eventos: list[dict]) -> dict:
    """La última `plantilla_elegida` del run ({} si no hay)."""
    return next((e.get("payload") or {} for e in reversed(eventos) if e.get("tipo") == "plantilla_elegida"), {})


def efecto_reel(entrada: dict | None, eventos: list[dict]) -> str | None:
    """R2 · Efecto de letra del título del Reel: el pedido en `video.efecto` ('ninguno' lo apaga) o, sin pedido, el
    mismo de la pieza (el de su `plantilla_elegida`). None = título sin efecto."""
    pedido = pedido_video(entrada) or {}
    if "efecto" in pedido:
        return None if pedido["efecto"] == "ninguno" else pedido["efecto"]
    return _plantilla(eventos).get("efecto")


def con_firma(guion: dict, ejecucion: Any) -> dict:
    """E4-3 · El guion con la marca de la persona (la de `run_iniciada`, congelada): su nombre en todas las escenas y, en
    el cierre, su logo y su @usuario. Sin nombre ni usuario firma Fidalia. Nunca vale la firma que mande el navegador."""
    marca = next((e["payload"].get("marca") for e in ejecucion.eventos if e["tipo"] == "run_iniciada"), None) or {}
    limpio = {k: v for k, v in guion.items() if k != "firma"}
    nombre, usuario = marca.get("nombre"), marca.get("usuario")
    if not (nombre or usuario):
        return limpio
    firma: dict[str, Any] = {}
    if nombre and usuario and "".join(nombre.lower().split()) != usuario:  # «luna» y @luna: alcanza con el @usuario
        firma["usuario"] = usuario
    else:
        nombre = f"@{usuario}" if usuario else nombre
    if marca.get("logo"):
        firma["logo"] = {"src": f"/api/runs/{ejecucion.run_id}/imagenes/{marca['logo']}", "alt": f"Logo de {nombre}"}
    return {**limpio, "marca": nombre, "firma": firma}


def con_efecto(guion: dict, ejecucion: Any) -> dict:
    """El guion con el efecto del Reel y dónde va (sin las claves si va sin efecto), TL3 el tamaño de la pieza y E4-3 la firma."""
    entrada = getattr(ejecucion, "entrada", None)
    efecto = efecto_reel(entrada, ejecucion.eventos)
    elegida = (getattr(ejecucion, "ajustes", None) or {}).get("reel")  # la que eligió mirando el Reel: manda sobre el pedido
    if elegida is not None:
        efecto = elegida.get("efecto") or _plantilla(ejecucion.eventos).get("efecto")
        efecto = None if efecto == "ninguno" else efecto
    limpio = con_firma({k: v for k, v in guion.items() if k not in ("efecto", "efecto_en", "tamano_letra")}, ejecucion)
    if tamano := _plantilla(ejecucion.eventos).get("tamano_letra"):
        limpio["tamano_letra"] = tamano
    if not efecto:
        return limpio
    lugares = (elegida if elegida is not None else pedido_video(entrada) or {}).get("efecto_en")  # dónde lo quiere la persona; sin pedido, en todos
    return {**limpio, "efecto": efecto, **({"efecto_en": list(lugares)} if lugares else {})}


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


def olvidar_reel(run_id: str) -> None:
    """Suelta el Reel automático de un run: la próxima consulta lo hace de nuevo, con los textos de ahora."""
    _reels.pop(run_id, None)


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
    previa = _previas.pop(run_id, None)
    if pedido is None or cliente is None or motivo_no_exportable(ejecucion.eventos):
        if previa:  # rechazado: el render previo ya no sirve
            previa.tarea.cancel()
        return _reels.get(run_id)
    if not pedido.get("principal"):  # RV4: con una pieza, el Reel lo arma la persona (elige el diseño y lo ve armarse)
        return _reels.get(run_id)
    if run_id in _reels:
        if _reels[run_id].estado == "listo" and ya_vencio(_reels[run_id].vence):
            _reels[run_id].vencer()
        return _reels[run_id]
    musica = (pedido.get("musica") or {}).get("pista")
    if previa:  # c5-8c: mismo guion que el aprobado → se adopta el render que ya está en marcha (o hecho)
        final = _guion_final(ejecucion, musica)
        if final is not None and nombre_mp4(run_id, final) == previa.nombre and previa.estado.estado != "error":
            _reels[run_id] = previa.estado
            return previa.estado
        previa.tarea.cancel()  # la persona editó una escena: se renderiza lo aprobado
    estado = _reels[run_id] = EstadoReel(estilo=pedido["estilo"], musica=musica)
    lanzar(producir_reel(ejecucion, cliente, estado, **dependencias))
    return estado


def es_reel_principal(entrada: dict | None) -> bool:
    """«Reel» solo: el único que el servidor hace por su cuenta."""
    return bool((pedido_video(entrada) or {}).get("principal"))


async def anotar_hecho(ejecucion: Any, guion: dict, nombre: str, cuando: str | None) -> None:
    """RV4 · El último MP4 que armó la persona queda como el Reel de la pieza (RV8: también con «Reel» solo)."""
    firma = firma_reel(textos_finales(ejecucion), pedido_video(getattr(ejecucion, "entrada", None)))
    await anotar_reel(ejecucion.run_id, nombre, firma, (guion.get("musica") or {}).get("pista"), cuando)
    olvidar_reel(ejecucion.run_id)


async def recuperar_reel(ejecucion: Any) -> EstadoReel | None:
    """RV4 · El Reel que la persona ya armó de esta pieza, si sus textos no cambiaron y el video sigue guardado."""
    run_id = ejecucion.run_id
    if motivo_no_exportable(ejecucion.eventos):
        return None
    actual = _reels.get(run_id)
    if actual is not None and not ya_vencio(actual.vence):
        return actual
    _reels.pop(run_id, None)
    pedido = pedido_video(getattr(ejecucion, "entrada", None))
    try:
        anotado = await reel_anotado(run_id, firma_reel(textos_finales(ejecucion), pedido))
        if anotado is None or ya_vencio(anotado["vence"]) or (mp4 := await buscar_mp4(run_id, anotado["nombre"])) is None:
            return None
    except AlmacenError as exc:
        log.warning("No se pudo buscar el Reel de %s: %s", run_id, exc)
        return None
    _reels[run_id] = EstadoReel(
        estilo=(pedido or {}).get("estilo", ""), estado="listo", pct=100, url=url_mp4(run_id, anotado["nombre"]),
        musica=anotado["musica"], avisos=leer_avisos(mp4), vence=anotado["vence"])
    return _reels[run_id]


def reintentar_reel(
    ejecucion: Any, cliente: Any, lanzar: Callable[[Coroutine], Any], **dependencias: Any,
) -> EstadoReel | None:
    """Vuelve a lanzar un Reel que terminó en error. Si no está en error (se está armando o ya está), no relanza:
    devuelve el estado de siempre (un doble clic no gasta dos renders). Lanza SinReintentos pasado el tope."""
    run_id = ejecucion.run_id
    actual = _reels.get(run_id)
    if actual is not None and actual.estado in ("error", "vencido"):
        if reintentos_restantes(run_id) <= 0:
            raise SinReintentos
        _reintentos[run_id] = _reintentos.get(run_id, 0) + 1
        del _reels[run_id]
        dependencias["forzar"] = True  # hacerlo de nuevo, no mostrar el anotado
    return lanzar_reel(ejecucion, cliente, lanzar, **dependencias)


async def producir_reel(
    ejecucion: Any, cliente: Any, estado: EstadoReel, *,
    dirigir: Callable[..., Any] = dirigir_video, render: Callable[..., Any] = renderizar,
    forzar: bool = False,
) -> None:
    """Guion del Director → MP4. Cualquier falla queda en `estado` (la persona sigue teniendo la pestaña Video)."""
    run_id, eventos = ejecucion.run_id, ejecucion.eventos
    try:
        textos = textos_finales(ejecucion)
        idioma, atribucion = _datos_run(eventos)
        fotos = fotos_candidatas(imagenes_vigentes(eventos), lambda ref: f"/api/runs/{run_id}/imagenes/{ref}")
        # c5-8a: con «Reel» solo, el guion ya lo escribió el Director del Reel (con las ediciones de la persona).
        guion = _guion_final(ejecucion, None, textos)
        firma = firma_reel(textos, pedido_video(ejecucion.entrada))
        if guion is None and not forzar and (anotado := await reel_anotado(run_id, firma)):
            # Ya se hizo (el servidor se reinició): se entrega el mismo, sin gastar otra llamada ni otro render.
            nombre, estado.musica, estado.vence = anotado["nombre"], anotado["musica"], anotado["vence"]
            if (mp4 := await buscar_mp4(run_id, nombre)) is not None:
                estado.avisos = leer_avisos(mp4)
                estado.estado, estado.pct, estado.url = "listo", 100, url_mp4(run_id, nombre)
                return
            if ya_vencio(estado.vence):
                estado.vencer()
                return
        if guion is None:
            r = await dirigir(cliente, textos, idioma=idioma, atribucion=atribucion,
                              estilo_pedido=estado.estilo, fotos=fotos,
                              pieza="poster" if es_poster(eventos) else "carrusel",
                              publicacion=publicacion_de(ejecucion.entrada))
            guion = con_efecto(dict(r.guion), ejecucion)
        if estado.musica:  # la música que eligió la persona manda
            guion["musica"] = {"pista": estado.musica}
        estado.musica = (guion.get("musica") or {}).get("pista")
        nombre = nombre_mp4(run_id, guion)
        salida = ruta_mp4(run_id, nombre)
        if await ya_renderizado(run_id, nombre) is None:
            preparado = preparar_guion(guion, run_id, textos, ejecucion.obtener_imagen)
            estado.estado = "render"
            async with TURNO_RENDER:
                if not salida.is_file():  # otro render del mismo guion pudo terminar mientras esperaba el turno
                    temporal = salida.with_suffix(".parcial.mp4")
                    salida.parent.mkdir(parents=True, exist_ok=True)
                    avisos = await render(preparado, temporal, lambda pct: setattr(estado, "pct", pct))
                    await publicar_mp4(temporal, salida, avisos)
        estado.avisos = leer_avisos(salida)
        estado.vence = await vence(run_id, nombre)
        await anotar_reel(run_id, nombre, firma, estado.musica, estado.vence)
        estado.estado, estado.pct, estado.url = "listo", 100, url_mp4(run_id, nombre)
    except (AgenteError, LLMError) as exc:
        estado.estado, estado.motivos = "error", [getattr(exc, "mensaje", None) or str(exc)]
        log.warning("Reel automático de %s: el Director falló: %s", run_id, estado.motivos)
    except AlmacenError as exc:
        estado.estado, estado.motivos = "error", ["No pudimos llegar a tus videos guardados. Prueba de nuevo en un minuto."]
        log.warning("Reel automático de %s: %s", run_id, exc)
    except RenderError as exc:
        estado.estado, estado.motivos = "error", exc.motivos
        log.warning("Reel automático de %s: no se renderizó: %s", run_id, exc.motivos)
    except asyncio.CancelledError:
        if _reels.get(run_id) is estado:  # apagado: la próxima consulta lo vuelve a lanzar (una previa no toca nada)
            _reels.pop(run_id, None)
        raise
    except Exception:  # noqa: BLE001 - el run ya está cerrado: se registra y se informa
        log.exception("Falló el Reel automático de %s", run_id)
        estado.estado, estado.motivos = "error", ["No se pudo hacer el Reel."]


def _guion_final(ejecucion: Any, musica: str | None, textos: dict | None = None) -> dict | None:
    """El guion del Director del Reel tal como se renderiza (textos vigentes y la música pedida), o None."""
    guion = guion_del_reel(ejecucion, textos if textos is not None else textos_finales(ejecucion))
    guion = con_efecto(guion, ejecucion) if guion is not None else None
    return {**guion, "musica": {"pista": musica}} if guion is not None and musica else guion


def guion_aprobado(ejecucion: Any) -> dict | None:
    """RV8 · El guion que se renderiza al aprobar un «Reel» solo, o None si el servidor se reinició y ya no está."""
    return _guion_final(ejecucion, ((pedido_video(ejecucion.entrada) or {}).get("musica") or {}).get("pista"))


def lanzar_previa(
    ejecucion: Any, cliente: Any, lanzar: Callable[[Coroutine], Any], **dependencias: Any,
) -> EstadoReel | None:
    """c5-8c · Al pedir la aprobación del Reel solo: renderiza YA el guion del Director del Reel (sin decidir nada)."""
    pedido = pedido_video(getattr(ejecucion, "entrada", None))
    run_id = ejecucion.run_id
    if pedido is None or cliente is None or run_id in _previas or run_id in _reels:
        return None
    musica = (pedido.get("musica") or {}).get("pista")
    guion = _guion_final(ejecucion, musica)
    if guion is None:
        return None
    estado = EstadoReel(estilo=pedido["estilo"], musica=musica)
    tarea = lanzar(producir_reel(ejecucion, cliente, estado, **dependencias))
    _previas[run_id] = _Previa(nombre_mp4(run_id, guion), estado, tarea)
    return estado


async def finalizar_con_reel(corutina: Coroutine, ejecucion: Any, cliente: Any, lanzar: Callable[[Coroutine], Any]) -> None:
    """Corre el orquestador y, al terminar aprobado, lanza el Reel en otra tarea (no ocupa el turno del run).
    c5-8c: le deja al run el aviso para renderizar antes, apenas pida la aprobación (lo usa el Reel solo)."""
    ejecucion.al_pedir_aprobacion = lambda: lanzar_previa(ejecucion, cliente, lanzar)
    await corutina
    lanzar_reel(ejecucion, cliente, lanzar)
