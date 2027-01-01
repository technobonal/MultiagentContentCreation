"""Rutas HTTP del backend: iniciar una ejecución (POST), su canal SSE de eventos (GET) y su aprobación (POST).

Modo de ejecución: lo decide el lifespan UNA vez al arrancar (app.state.contexto). Si hay contexto,
POST /api/runs lanza el orquestador real; si es None, el de relleno (simulado).
"""

import asyncio
import re
import time
from functools import partial
from types import SimpleNamespace

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request
from fastapi.responses import JSONResponse, Response, StreamingResponse

from app import config
from app.events.cargador import RunNoEncontrado, cargar_eventos
from app.events.emisor import filtrar_desde, flujo_sse, flujo_vivo
from app.events.validador import comprobar_entrada
from app.fuentes.biblioteca import guardar_fuente, listar_fuentes, tope_bytes
from app.fuentes.cargador_fuente import FuenteError, cargar_fuente
from app.agentes.foto_de_fuente import huecos_de_ficha
from app.agentes.fotos_propias import faltantes
from app.fuentes.fotos import borrar_foto as borrar_foto_guardada
from app.fuentes.fotos import carpeta_fotos, guardar_foto, listar_fotos, miniatura, ruta_foto
from app.resolution import cargar_fichas, resolver
from app.agentes.asesor import asesorar, frases_a_revisar
from app.agentes.cliente_asesor import AsesorNoDisponible, ClienteAsesor
from app.agentes.critico_revision import cliente_revision, revisar_slides
from app.agentes import lecciones as lecc
from app.almacen import crear_almacen
from app.cuentas import carpeta_fuentes, puede_ver
from app.cuentas.borrado import borrar_pieza
from app.runs.ajustes import AjusteInvalido, ficha_de_reel, plantilla_del_run, validar_ajustes, validar_letra_reel, validar_textos
from app.runs.aprobacion import DecisionInvalida, textos_vigentes, validar_decision
from app.runs.control_dibujo import ControlInvalido, es_repetido, validar_control
from app.runs.aprendizaje import agregar, filtrar, opciones_de_filtro
from app.cuentas.cupo import CupoAgotado, aplica_cupo, es_exento, obtener_cupos
from app.cuentas.logo import REFERENCIA_LOGO, marca_del_run
from app.runs.metricas import leer_metricas
from app.runs.persistencia import clave_imagen
from app.runs.mis_carruseles import listar as listar_carruseles
from app.runs import portada as portadas
from app.runs.rechazos import leer_rechazos
from app.runs.reverificacion import validar_reverificacion
from app.runs.semaforo import informe
from app.runs.contexto_real import ORIGEN_REAL, ContextoReal
from app.runs.orquestador import ejecutar_run
from app.runs.orquestador_real import ejecutar_run_real
from app.runs.orquestador_reel import es_reel_solo
from app.video.reel_auto import finalizar_con_reel, olvidar_reel
from app.video.reel_guardado import CLAVE as REEL_ARMADO, dejar_armado, validar_reel_armado
from app.runs.registro import EstadoRun, LimiteDeRuns, RegistroRuns, obtener_registro_runs
from app.runs.relleno import ORIGEN_RELLENO
from app.version import huella_actual, pagina_actual
from app.render.exportar import (
    ExportarError, armar_pdf, armar_pdf_a4, armar_zip, capturar_slides, comprobar_slides, es_poster, motivo_no_exportable,
)

router = APIRouter(prefix="/api")

# Cabeceras de toda respuesta SSE.
CABECERAS_SSE = {
    "Cache-Control": "no-cache",  # un flujo vivo no se cachea
    "X-Accel-Buffering": "no",  # Nginx (OCI) no debe acumular el flujo en un buffer
}


def obtener_brecha_max() -> float:
    """Dependencia que entrega la brecha máxima; las pruebas la reemplazan por 0."""
    return config.BRECHA_MAX_SEG


def obtener_ritmo_relleno() -> float:
    """Dependencia que entrega la pausa entre eventos del relleno; las pruebas la reemplazan por 0."""
    return config.RITMO_RELLENO_SEG


def obtener_latido() -> float:
    """Dependencia que entrega los segundos entre latidos del SSE; las pruebas pueden acortarla."""
    return config.LATIDO_SEG


def obtener_contexto(request: Request) -> ContextoReal | None:
    """Dependencia que entrega el contexto real (modo real) o None (modo relleno).

    Lo guarda el lifespan en app.state; si la app se usa sin lifespan (pruebas sin `with`), no existe y es None.
    """
    return getattr(request.app.state, "contexto", None)


def _del_usuario(ejecucion, request: Request):
    """SD1c · La ejecución si es de quien pide (o si CUENTAS=0); si no, None, y la ruta responde 404 como si no
    existiera (no revela que hay un run de otro con ese id)."""
    usuario = getattr(request.state, "usuario", None)
    if ejecucion is None or usuario is None or not puede_ver(getattr(ejecucion, "dueno", None), usuario):
        return None
    return ejecucion


def _sesion(request: Request) -> dict[str, str] | None:
    """La cookie de sesión de quien pide, para que el navegador de la exportación entre como esa persona (SD1c)."""
    token = request.cookies.get(config.SESION_COOKIE)
    return {config.SESION_COOKIE: token} if config.CUENTAS and token else None


def _rechazo(codigo: int, motivos: list[str], cabeceras: dict | None = None) -> JSONResponse:
    """Respuesta de error con la lista de motivos (mismo formato que evento_invalido)."""
    return JSONResponse(status_code=codigo, content={"motivos": motivos}, headers=cabeceras)


@router.get("/runs")
async def mis_carruseles(request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """SD1f · «Mis carruseles»: los carruseles de quien pide, del más nuevo al más viejo (tope 50)."""
    metricas = _mios(await asyncio.to_thread(leer_metricas, config.METRICAS_ARCHIVO), request)
    vivas = _mios(registro.en_memoria(), request)
    return {"carruseles": listar_carruseles(metricas, vivas)}


@router.post("/runs", status_code=201)
async def iniciar_run(
    request: Request,
    registro: RegistroRuns = Depends(obtener_registro_runs),
    ritmo_relleno: float = Depends(obtener_ritmo_relleno),
    contexto: ContextoReal | None = Depends(obtener_contexto),
):
    """Valida la entrada (forma y reglas cruzadas), crea la ejecución y lanza el orquestador.

    Responde 201 con el run_id y la URL del canal de eventos. El cuerpo se valida contra
    input.schema.json (la única fuente de verdad), no contra un modelo Pydantic.
    Sin contexto lanza el relleno; con contexto, carga la fuente y lanza el orquestador real.
    """
    try:
        entrada = await request.json()
    except ValueError:  # cuerpo vacío, no JSON o con codificación inválida
        return _rechazo(422, ["el cuerpo no es un JSON válido"])

    motivos = comprobar_entrada(entrada)  # forma
    if motivos:
        return _rechazo(422, motivos)

    resolucion, motivos = resolver(entrada, cargar_fichas())  # reglas que cruzan archivos
    if motivos:
        return _rechazo(422, motivos)

    # SD1f-5: cada foto propia pedida tiene que existir en la carpeta de quien pide.
    pedidas = entrada.get("recursos", {}).get("imagenes", [])
    if pedidas and (perdidas := await asyncio.to_thread(lambda: faltantes(pedidas, _carpeta_fotos(request)))):
        return _rechazo(422, [f"no está la foto «{n}» en tus fotos" for n in perdidas])

    fuente = None
    # Modo real: la fuente se carga ANTES de crear la ejecución, así un error 422 no consume un cupo.
    if contexto is not None:
        try:
            # Va en un hilo aparte: leer y fragmentar un archivo grande no debe bloquear el bucle de asyncio.
            fuente = await asyncio.to_thread(lambda: cargar_fuente(entrada["fuente"]["referencia"],
                                                                   carpeta_fuentes(request.state.usuario)))  # SD1c-3: las suyas
        except FuenteError as exc:  # referencia inválida, PDF sin texto o protegido, archivo inexistente, vacío, etc.
            return _rechazo(422, [exc.mensaje])

    origen = ORIGEN_REAL if contexto is not None else ORIGEN_RELLENO
    usuario = request.state.usuario
    # E4-2: la firma de la imagen. Antes de reservar el cupo: si la nube falla, no se gasta.
    firma, logo = await asyncio.to_thread(lambda: marca_del_run(usuario, crear_almacen()))
    # SD3b: el cupo se reserva antes de crear (validación y fuente ya pasaron: un 422 no gasta cupo).
    reserva = None
    if aplica_cupo():
        cupos = obtener_cupos()
        try:
            reserva = await asyncio.to_thread(cupos.reservar, usuario.id, es_exento(usuario.email))
        except CupoAgotado as exc:
            libera = time.strftime("%H:%M", time.localtime(exc.libera))
            return _rechazo(429, [f"{exc} El próximo se libera a las {libera}."],
                            {"Retry-After": str(max(1, int(exc.libera - time.time())))})
    try:
        ejecucion = registro.crear(entrada, resolucion, origen, dueno=usuario.id)
    except LimiteDeRuns as exc:  # fila llena o ya tiene uno generándose: que reintente más tarde
        if reserva is not None:  # no entró: el cupo se devuelve
            await asyncio.to_thread(cupos.devolver, usuario.id, reserva)
        return _rechazo(429, [str(exc)], {"Retry-After": "10"})
    ejecucion.marca = firma
    if logo is not None:
        ejecucion.guardar_imagen(REFERENCIA_LOGO, logo, "image/png")
    if reserva is not None:  # si el run falla por un error nuestro, el carrusel no cuenta
        ejecucion.al_fallar = lambda: cupos.devolver(usuario.id, reserva)

    # Cada modo encola su orquestador (SD3a: arranca cuando haya turno); el real recibe su copia del kit de marca.
    if contexto is not None:
        corutina = ejecutar_run_real(ejecucion, fuente, contexto.cliente, contexto.kit_para_run())
        # PO1-c5: si pidió Reel, al aprobar se hace solo (en otra tarea: no ocupa el turno del run).
        registro.encolar(ejecucion, finalizar_con_reel(corutina, ejecucion, contexto.cliente,
                                                        partial(registro.lanzar, ejecucion=ejecucion)))
    else:
        registro.encolar(ejecucion, ejecutar_run(ejecucion, ritmo_relleno))
    return {"run_id": ejecucion.run_id, "url_eventos": f"/api/runs/{ejecucion.run_id}/eventos",
            "posicion": registro.posicion(ejecucion.run_id)}


@router.get("/runs/{run_id}/cola")
async def ver_cola(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)) -> dict:
    """SD3a · Dónde está el run: `posicion` 0 = generando, 1… = lugar en la fila, null = ya no compite por turno
    (espera aprobación o terminó). El lienzo lo consulta mientras todavía no llegó ningún evento."""
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    return {"posicion": registro.posicion(run_id), "turnos": registro.max_activos}


@router.post("/runs/{run_id}/aprobacion", status_code=202)
async def aprobar_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Registra la decisión de la persona sobre un run que espera aprobación (HITL).

    Cuerpo: {"ediciones": [{"slide": 2, "campo": "cuerpo", "texto": "..."}], "comentario": "..."}, con las dos
    claves opcionales. Responde 202: los eventos `editada`, `aprobada` y `run_finalizada` los emite el run y
    llegan por el SSE. 404 si el run no existe, 409 si no está esperando (no lo pidió, ya se decidió o venció el
    tiempo) y 422 con los motivos si la decisión no cumple las reglas.
    """
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)  # tras un reinicio, se reanuda la espera
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not ejecucion.esperando_decision:
        return _rechazo(409, ["Esta pieza ya no espera una decisión: ya se decidió o venció el tiempo."])
    try:
        cuerpo = await request.json()
    except ValueError:  # cuerpo vacío, no JSON o con codificación inválida
        return _rechazo(422, ["el cuerpo no es un JSON válido"])
    try:
        decision = validar_decision(cuerpo, ejecucion.eventos, ejecucion.resolucion.ficha)
    except DecisionInvalida as exc:
        return _rechazo(422, exc.motivos)
    # Entre la comprobación y aquí no hay ningún await: si otra decisión llegó primero, esta pierde.
    if not ejecucion.registrar_decision(decision):
        return _rechazo(409, ["Ya decidiste sobre esta pieza."])
    return {"run_id": run_id, "ediciones": len(decision.ediciones)}


@router.post("/runs/{run_id}/reverificar", status_code=202)
async def reverificar_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Pide volver a verificar un slide sin cerrar el run (A5), mientras espera la decisión.

    Cuerpo: {"slide": 2, "modo": "edicion"|"agente", "ediciones": [...]}. En «edicion» el revisor juzga el texto que
    editaste; en «agente» el corrector lo reescribe y el revisor lo re-verifica. Responde 202: las nuevas
    verificaciones y correcciones llegan por el SSE y el semáforo (`GET /informe`) se actualiza. 404 si no existe;
    409 si no espera decisión, ya se decidió, hay una re-verificación en curso o se agotó el tope; 422 si el pedido
    no cumple las reglas.
    """
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not ejecucion.esperando_decision or ejecucion.decision_recibida:
        return _rechazo(409, ["Esta pieza ya no espera una decisión: ya se decidió o venció el tiempo."])
    if ejecucion.reanudada:
        return _rechazo(409, [MOTIVO_REANUDADA])
    if es_reel_solo(ejecucion.entrada):  # no tiene re-verificación: aceptarlo gastaba un intento sin cambiar nada
        return _rechazo(409, ["En un Reel el texto se cambia después de aprobarlo, en «Corregir texto»."])
    if ejecucion.reverificando:
        return _rechazo(409, ["Ya hay una corrección en curso: espera a que termine."])
    if ejecucion.rondas_reverif >= config.REVERIF_MAX_RONDAS:
        return _rechazo(409, [f"Ya usaste las {config.REVERIF_MAX_RONDAS} correcciones de esta pieza."])
    try:
        cuerpo = await request.json()
    except ValueError:
        return _rechazo(422, ["el cuerpo no es un JSON válido"])
    try:
        pedido = validar_reverificacion(cuerpo, ejecucion.eventos, ejecucion.resolucion.ficha)
    except DecisionInvalida as exc:
        return _rechazo(422, exc.motivos)
    # Entre la comprobación y aquí no hay await: si una decisión final llegó primero, este pedido pierde.
    if not ejecucion.registrar_reverificacion(pedido):
        return _rechazo(409, ["Esta pieza ya no acepta correcciones: ya se decidió o hay otra en curso."])
    return {"run_id": run_id, "slide": pedido.slide, "slides": sorted(pedido.alcance), "modo": pedido.modo}


MOTIVO_REANUDADA = (
    "El servidor se reinició mientras este carrusel esperaba tu decisión: puedes aprobarlo, editarlo o rechazarlo, "
    "pero ya no corregirlo con el agente ni consultar al asesor."
)


def obtener_cliente_asesor() -> ClienteAsesor:
    """Dependencia aparte para que las pruebas pongan un asesor falso (sin red ni claves)."""
    return ClienteAsesor()


@router.post("/runs/{run_id}/asesor")
async def pedir_consejo(
    run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs),
    cliente: ClienteAsesor = Depends(obtener_cliente_asesor),
):
    """La persona pide una segunda opinión. Envía las frases y sus fragmentos de la fuente a Cloudflare.

    Emite `asesoria` y devuelve el semáforo actualizado. 404 sin run; 409 si no espera decisión, ya hay una consulta
    en curso, se agotaron las consultas o se decidió mientras tanto; 422 si no hay textos; 503 si no está disponible.
    """
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not ejecucion.esperando_decision or ejecucion.decision_recibida:
        return _rechazo(409, ["El asesor solo opina mientras la pieza espera tu decisión."])
    if ejecucion.reanudada:
        return _rechazo(409, [MOTIVO_REANUDADA])
    if ejecucion.asesorando:
        return _rechazo(409, ["El asesor ya está revisando: espera su respuesta."])
    if sum(e["tipo"] == "asesoria" for e in ejecucion.eventos) >= config.ASESOR_MAX_CONSULTAS:
        return _rechazo(409, [f"Ya usaste las {config.ASESOR_MAX_CONSULTAS} consultas de esta pieza."])
    del_redactor = {(e["slide"], e["payload"]["campo"]) for e in ejecucion.eventos if e["tipo"] == "texto_propuesto"}
    frases = frases_a_revisar(textos_vigentes(ejecucion.eventos), del_redactor)
    if not frases:
        return _rechazo(422, ["No hay textos del redactor para revisar."])
    # Entre las comprobaciones y esta marca no hay ningún await: dos pedidos a la vez no pasan los dos.
    ejecucion.asesorando = True
    try:
        payload = await asesorar(cliente, frases, ejecucion.material_asesor)
        if not ejecucion.esperando_decision or ejecucion.decision_recibida:
            return _rechazo(409, ["Ya decidiste sobre esta pieza mientras el asesor revisaba: su consejo no se registró."])
        await ejecucion.emitir(agente="asesor", tipo="asesoria", payload=payload)
    except AsesorNoDisponible as exc:
        return _rechazo(503, [exc.mensaje])
    finally:
        ejecucion.asesorando = False
    return informe(ejecucion.eventos)


def obtener_cliente_critico() -> ClienteAsesor:
    """Dependencia aparte para que las pruebas pongan un crítico falso (sin red ni claves)."""
    return cliente_revision()


@router.post("/runs/{run_id}/critico_visual")
async def pedir_revision_visual(
    run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs),
    cliente: ClienteAsesor = Depends(obtener_cliente_critico),
):
    """F4 tanda 3 · La persona pide que el crítico visual mire los slides armados. Fotografía cada slide con foto y
    los envía a Cloudflare. Emite `revision_visual` (sus alertas solo ponen en rojo) y devuelve el semáforo.

    404 sin run; 409 si no espera decisión, ya hay una revisión en curso, se agotaron o se decidió mientras tanto;
    422 si no hay fotos; 502 si no se pudo fotografiar; 503 si el modelo no está disponible.
    """
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not ejecucion.esperando_decision or ejecucion.decision_recibida:
        return _rechazo(409, ["El crítico visual solo revisa mientras la pieza espera tu decisión."])
    if ejecucion.reanudada:
        return _rechazo(409, [MOTIVO_REANUDADA])
    if ejecucion.revisando_visual:
        return _rechazo(409, ["El crítico visual ya está mirando los slides: espera su respuesta."])
    if sum(e["tipo"] == "revision_visual" for e in ejecucion.eventos) >= config.CRITICO_REVISION_MAX:
        return _rechazo(409, [f"Ya usaste las {config.CRITICO_REVISION_MAX} revisiones de fotos de esta pieza."])
    con_foto = sorted({e["slide"] for e in ejecucion.eventos if e["tipo"] == "colocar_imagen"})
    if not con_foto:
        return _rechazo(422, ["Este carrusel no tiene fotos para revisar."])
    # Entre las comprobaciones y esta marca no hay ningún await: dos pedidos a la vez no pasan los dos.
    ejecucion.revisando_visual = True
    try:
        url_base = config.EXPORTAR_URL_BASE or str(request.base_url)
        try:
            pngs = await asyncio.to_thread(capturar_slides, url_base, run_id, revision=True, cookies=_sesion(request))
        except ExportarError as exc:
            return _rechazo(502, [str(exc)])
        capturas = {n: pngs[n - 1] for n in con_foto if n <= len(pngs)}
        payload = await revisar_slides(cliente, capturas)
        if not ejecucion.esperando_decision or ejecucion.decision_recibida:
            return _rechazo(409, ["Ya decidiste sobre esta pieza mientras el crítico miraba: su revisión no se registró."])
        await ejecucion.emitir(agente="critico_visual", tipo="revision_visual", payload=payload)
    except AsesorNoDisponible as exc:
        return _rechazo(503, [exc.mensaje])
    finally:
        ejecucion.revisando_visual = False
    return informe(ejecucion.eventos)


@router.post("/runs/{run_id}/control_dibujo")
async def recibir_control_dibujo(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Control del slide terminado: el lienzo manda lo que midió en el dibujo real (texto sobre foto, cortado o fuera
    del slide) y se emite `control_dibujo`; el semáforo pone en rojo esos slides. Un control igual al último no se
    repite. Devuelve el semáforo. 404 sin run; 409 si no espera decisión; 422 si el cuerpo no cumple el contrato.
    """
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if not ejecucion.esperando_decision or ejecucion.decision_recibida:
        return _rechazo(409, ["El control del dibujo solo cuenta mientras la pieza espera tu decisión."])
    try:
        cuerpo = await request.json()
    except ValueError:
        return _rechazo(422, ["el cuerpo no es un JSON válido"])
    try:
        payload = validar_control(cuerpo, ejecucion.eventos, run_id)
    except ControlInvalido as exc:
        return _rechazo(422, exc.motivos)
    if not es_repetido(payload, ejecucion.eventos):
        await ejecucion.emitir(agente="sistema", tipo="control_dibujo", payload=payload)
    return informe(ejecucion.eventos)


@router.get("/runs/{run_id}/ajustes")
async def ajustes_de_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Retoques de la pieza ya terminada (`efecto`, `variante`, `textos`, `reel`, `reel_armado`); {} si no tiene."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    if dejar_armado(ejecucion):  # RV8: «Reel» solo abre con el Reel aprobado ya puesto
        ejecucion.avisar_cambio()
    return ejecucion.ajustes


@router.put("/runs/{run_id}/ajustes")
async def cambiar_ajustes(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Retoca una pieza aprobada sin regenerarla (`runs/ajustes.py`): efecto de las letras, paleta o, en un pedido
    aparte, `{"textos": [{"slide", "campo", "texto"}]}` o la letra del Reel, `{"reel": {"efecto", "efecto_en"}}`,
    o el Reel que armó, `{"reel_armado": {...}}` (`video/reel_guardado.py`). Lo respetan el lienzo, la descarga y el Reel. 404 sin run;
    409 si no terminó aprobada; 422 si el pedido no vale."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    try:
        cuerpo = await request.json()
    except ValueError:
        return _rechazo(422, ["el cuerpo no es un JSON válido"])
    try:
        if isinstance(cuerpo, dict) and set(cuerpo) == {"textos"}:
            if es_reel_solo(ejecucion.entrada):
                ficha = ficha_de_reel(ejecucion.eventos)
            else:  # la ficha del propio run: con letra grande sus límites son más cortos que los del diseño
                ficha = getattr(ejecucion.resolucion, "ficha", None) or cargar_fichas().get(plantilla_del_run(ejecucion.eventos))
            textos = validar_textos(cuerpo["textos"], ejecucion.eventos, ficha or {"slides": []}, ejecucion.ajustes.get("textos") or ())
            nuevos = {"textos": textos}
            if textos != (ejecucion.ajustes.get("textos") or []):
                ejecucion.ajustes.pop(REEL_ARMADO, None)
                olvidar_reel(run_id)  # el Reel ya hecho dice lo de antes: se rehace con el texto corregido
        elif isinstance(cuerpo, dict) and set(cuerpo) == {"reel"}:
            nuevos = {"reel": validar_letra_reel(cuerpo["reel"], ejecucion.eventos)}
        elif isinstance(cuerpo, dict) and set(cuerpo) == {REEL_ARMADO}:
            nuevos = {REEL_ARMADO: validar_reel_armado(cuerpo[REEL_ARMADO], ejecucion)}
        else:
            nuevos = validar_ajustes(cuerpo, ejecucion.eventos, cargar_fichas())
        ejecucion.ajustes = {**ejecucion.ajustes, **nuevos}
        portadas.olvidar(run_id)
    except AjusteInvalido as exc:
        return _rechazo(exc.codigo, exc.motivos)
    ejecucion.avisar_cambio()
    return ejecucion.ajustes


@router.get("/runs/{run_id}/informe")
async def informe_de_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Semáforo del run (verde o rojo por slide, con sus motivos). Es el mismo que decide si se puede aprobar."""
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    # `reverificando`: la tarjeta del slide sabe cuándo terminó «Corregir con el agente» para mostrar el resultado.
    # `reanudada`: después de un reinicio la pantalla oculta re-verificar y el asesor (el servidor los rechaza).
    return {**informe(ejecucion.eventos), "reverificando": ejecucion.reverificacion_en_curso,
            "reanudada": ejecucion.reanudada, "decidir_hasta": ejecucion.decidir_hasta}


def _leccion_dict(lec: lecc.Leccion) -> dict:
    """Lección como la ve el cliente (mismas claves que el modelo)."""
    return {"agente": lec.agente, "texto": lec.texto, "origen": lec.origen, "fecha": lec.fecha, "estado": lec.estado,
            "evidencia": lec.evidencia}


FORMATOS_EXPORTAR = {"zip": "application/zip", "pdf": "application/pdf", "png": "image/png", "pdf_a4": "application/pdf"}
# PO1-c4: un carrusel baja como ZIP o PDF; un póster, como PNG suelto, PDF 4:5 o PDF A4 para imprimir.
FORMATOS_CARRUSEL = frozenset({"zip", "pdf"})
FORMATOS_POSTER = frozenset({"png", "pdf", "pdf_a4"})


@router.get("/runs/{run_id}/exportar")
async def exportar_run(
    run_id: str, request: Request, formato: str = Query("zip"), registro: RegistroRuns = Depends(obtener_registro_runs),
):
    """P1 · Descarga la pieza aprobada. Carrusel: ZIP con un PNG de 1080×1350 por slide, o PDF de una página por slide.
    Póster (PO1-c4): PNG de 1080×1350, PDF 4:5 o PDF A4 (fotografiado al doble para imprimir)."""
    if formato not in FORMATOS_EXPORTAR:
        raise HTTPException(status_code=422, detail="El formato tiene que ser «zip», «pdf», «png» o «pdf_a4».")
    ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    motivo = motivo_no_exportable(ejecucion.eventos)
    if motivo:
        raise HTTPException(status_code=409, detail=motivo)
    poster = es_poster(ejecucion.eventos)
    if formato not in (FORMATOS_POSTER if poster else FORMATOS_CARRUSEL):
        detalle = "Un póster se descarga como PNG, PDF o PDF A4." if poster else "Un carrusel se descarga como ZIP o PDF."
        raise HTTPException(status_code=422, detail=detalle)
    escala = 2 if formato == "pdf_a4" else 1
    url_base = config.EXPORTAR_URL_BASE or str(request.base_url)
    try:
        pngs = await asyncio.to_thread(capturar_slides, url_base, run_id, cookies=_sesion(request), escala=escala)
        comprobar_slides(pngs, poster=poster, escala=escala)  # que las plataformas lo acepten sin fallas
    except ExportarError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc
    nombre = f"{'poster' if poster else 'carrusel'}-{run_id}"
    if formato == "zip":
        datos = armar_zip(pngs, nombre)
    elif formato == "png":
        datos = pngs[0]
    elif formato == "pdf_a4":
        datos = await asyncio.to_thread(armar_pdf_a4, pngs[0])
    else:
        datos = await asyncio.to_thread(armar_pdf, pngs, "Póster" if poster else "Carrusel")
    extension = "pdf" if formato == "pdf_a4" else formato
    sufijo = "-a4" if formato == "pdf_a4" else ""
    return Response(
        datos, media_type=FORMATOS_EXPORTAR[formato],
        headers={"Content-Disposition": f'attachment; filename="{nombre}{sufijo}.{extension}"', "Cache-Control": "no-store"},
    )


@router.get("/version")
def version(respuesta: Response) -> dict:
    """La huella de los contratos y el build de la página que sirve el servidor: si la pestaña tiene otros, se recarga."""
    respuesta.headers["Cache-Control"] = "no-store"
    return {"contratos": huella_actual(), "pagina": pagina_actual(config.FRONTEND_DIST)}


@router.get("/fuentes")
def fuentes(request: Request) -> dict:
    """Las fuentes de quien pide (P2, SD1c-3), la más reciente primero: para elegirlas en «Nuevo carrusel»."""
    return {"fuentes": listar_fuentes(carpeta_fuentes(request.state.usuario))}


@router.post("/fuentes", status_code=201)
async def subir_fuente(request: Request, nombre: str = Query(..., max_length=255)):
    """Sube una fuente (P2): el cuerpo son los bytes del archivo, el nombre va en `?nombre=`.

    Sin multipart a propósito (no suma dependencias). Se corta la lectura apenas pasa el tope, así un archivo
    enorme no se carga entero en memoria. Responde 201 con el nombre final (puede llevar « (2)» si ya existía).
    """
    try:
        tope = tope_bytes(nombre)
    except Exception:  # nombre raro: lo rechaza guardar_fuente con su mensaje
        tope = config.FUENTE_MAX_BYTES
    partes, total = [], 0
    async for trozo in request.stream():
        total += len(trozo)
        if total > tope:
            return _rechazo(413, [f"El archivo supera el máximo de {tope // 1024} KB."])
        partes.append(trozo)
    try:
        final = await asyncio.to_thread(
            lambda: guardar_fuente(nombre, b"".join(partes), carpeta_fuentes(request.state.usuario)))
    except FuenteError as exc:
        return _rechazo(422, [exc.mensaje])
    return {"nombre": final}


def _carpeta_fotos(request: Request):
    return carpeta_fotos(carpeta_fuentes(request.state.usuario))


@router.get("/fotos")
def fotos(request: Request) -> dict:
    """SD1f-3 · Las fotos propias de quien pide, la más reciente primero, con su tamaño en píxeles."""
    return {"fotos": listar_fotos(_carpeta_fotos(request))}


@router.post("/fotos", status_code=201)
async def subir_foto(request: Request, nombre: str = Query(..., max_length=255)):
    """SD1f-3 · Sube una foto JPG/PNG (los bytes en el cuerpo, el nombre en `?nombre=`), con tope de peso."""
    tope = config.FOTO_MAX_BYTES
    partes, total = [], 0
    async for trozo in request.stream():
        total += len(trozo)
        if total > tope:
            return _rechazo(413, [f"La foto supera el máximo de {tope // 1024} KB."])
        partes.append(trozo)
    try:
        ficha = await asyncio.to_thread(lambda: guardar_foto(nombre, b"".join(partes), _carpeta_fotos(request)))
    except FuenteError as exc:
        return _rechazo(422, [exc.mensaje])
    return ficha


@router.delete("/fotos/{nombre}", status_code=204)
def borrar_foto(nombre: str, request: Request) -> Response:
    """SD1f-5 · Borra una foto propia de quien pide; 404 si no es suya o no existe. Los runs ya hechos guardan su copia."""
    if not borrar_foto_guardada(_carpeta_fotos(request), nombre):
        raise HTTPException(status_code=404, detail="No existe esa foto.")
    return Response(status_code=204)


@router.get("/fotos/{nombre}")
def ver_foto(nombre: str, request: Request, ancho: int | None = None):
    """SD1f-3 · La foto; con `?ancho=160|320|640` (SD1f-6), su miniatura. 404 si no es de quien pide o no existe."""
    if ancho is not None:
        datos = miniatura(_carpeta_fotos(request), nombre, ancho)
        if datos is None:
            raise HTTPException(status_code=404, detail="No existe esa foto o ese tamaño.")
        return Response(content=datos, media_type="image/jpeg", headers={
            "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})
    hallada = ruta_foto(_carpeta_fotos(request), nombre)
    if hallada is None:
        raise HTTPException(status_code=404, detail="No existe esa foto.")
    ruta, mime = hallada
    return Response(content=ruta.read_bytes(), media_type=mime, headers={
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})


@router.get("/plantillas")
def plantillas() -> dict:
    """Plantillas del catálogo (P3) con lo mínimo para elegirlas: id, descripción, colores de fondo, y sus paletas
    (variantes, con los colores que quedan para pintar la muestra) y formas (composiciones) para el submenú."""
    salida = []
    for id_, ficha in cargar_fichas().items():
        fondos = list(dict.fromkeys(s.get("fondo") for s in ficha.get("slides", []) if s.get("fondo")))
        variantes = ficha.get("variantes") or []
        # Los colores base son los que reemplazan las variantes: la de la plantilla («aurora») los deja igual.
        base = list(dict.fromkeys(c.upper() for v in variantes for c in v.get("reemplazos", {})))
        roles = {sl["numero"]: sl.get("rol", "") for sl in ficha.get("slides", [])}
        salida.append({
            "id": id_, "descripcion": ficha.get("descripcion", ""), "fondos": fondos[:2],
            "num_slides": len(ficha.get("slides", [])),
            "formato": ficha.get("formato", ""),  # PO1: carrusel o póster (el formulario muestra las del tipo elegido)
            "tipo_mensaje": ficha.get("tipo_mensaje", ""),  # PO1-c3: en el póster es su objetivo (evento, promoción…)
            "etiquetas": list(ficha.get("etiquetas", [])),  # PO1-d2: el estilo del póster (retro, urbano…) sale de acá
            "variantes": [{"id": v["id"], "nombre": v["nombre"],
                           "colores": [{k.upper(): c for k, c in v.get("reemplazos", {}).items()}.get(b, b) for b in base],
                           # SD1f-2: la vista previa pinta la plantilla con la paleta elegida, como el lienzo.
                           "reemplazos": dict(v.get("reemplazos", {}))}
                          for v in variantes],
            "composiciones": [{"id": c["id"], "nombre": c["nombre"]} for c in ficha.get("composiciones") or []],
            "moldes": [{"id": m["id"], "nombre": m["nombre"], "slides": m["slides"], "fondo": m["fondo"]}
                       for m in ficha.get("moldes") or []],
            "efectos": [{"id": e["id"], "nombre": e["nombre"]} for e in ficha.get("efectos") or []],
            "ideal_para": ficha.get("ideal_para") or [],
            # SD1f-6: los huecos de imagen (slide y rol del slide) para la tira «Fotos del carrusel».
            "huecos": [{"slide": h.slide, "rol": roles.get(h.slide, "")} for h in huecos_de_ficha(ficha)],
        })
    return {"plantillas": salida}


@router.get("/lecciones")
async def listar_lecciones(request: Request):
    """Lecciones para revisar (plan A6): candidatas pendientes (destiladas de los rechazos), aprobadas y descartadas.

    Las aprobadas son las que viajan al prompt de su agente. Solo lectura; decidir va por POST.
    """
    return await asyncio.to_thread(_lecciones_para_revisar, request)


def _mios(registros, request: Request) -> list:
    """SD1c-2 · Solo los registros (métricas, rechazos, lecciones) de quien pide; con CUENTAS=0, todos."""
    usuario = request.state.usuario
    return [r for r in registros
            if puede_ver(r.get("dueno") if isinstance(r, dict) else getattr(r, "dueno", None), usuario)]


def _lecciones_para_revisar(request: Request, agente: str | None = None) -> dict:
    """Pendientes, aprobadas y descartadas de quien pide (con `agente`, solo las suyas); /lecciones y /aprendizaje."""
    registros = _mios(leer_rechazos(config.RECHAZOS_ARCHIVO), request)
    # M3.6: además de los rechazos, los problemas repetidos guardados en las métricas proponen lecciones.
    estado = lecc.reconciliar(registros, _mios(lecc.cargar(config.LECCIONES_ARCHIVO), request),
                              _mios(leer_metricas(config.METRICAS_ARCHIVO), request))

    def lista(lecciones):
        return [_leccion_dict(l) for l in lecciones if agente is None or l.agente == agente]

    return {
        "tope_por_agente": config.LECCIONES_MAX_POR_AGENTE,
        "pendientes": lista(estado.pendientes),
        "aprobadas": lista(estado.aprobadas),
        "descartadas": lista(estado.descartadas),
    }


DECIDIENDO = asyncio.Lock()
_DIA = re.compile(r"^\d{4}-\d{2}-\d{2}$")


@router.get("/aprendizaje")
async def ver_aprendizaje(
    request: Request, fuente: str | None = None, plantilla: str | None = None, agente: str | None = None,
    desde: str | None = None, hasta: str | None = None,
):
    """Datos de la pestaña Aprendizaje (plan M2): dónde erró cada agente, qué se repite y qué lecciones hay.

    Filtros opcionales: fuente, plantilla, agente, desde/hasta (días AAAA-MM-DD, inclusive). Todo sale de las
    métricas guardadas al cerrar cada run (`metricas_runs.jsonl`), por código. Solo lectura. 422 si un filtro no
    tiene formato válido.
    """
    motivos = [f"«{nombre}» debe ser una fecha AAAA-MM-DD." for nombre, valor in (("desde", desde), ("hasta", hasta))
               if valor is not None and not _DIA.match(valor)]
    if agente is not None and agente not in lecc.AGENTES:
        motivos.append(f"«agente» debe ser uno de: {', '.join(lecc.AGENTES)}.")
    if motivos:
        return _rechazo(422, motivos)
    metricas = _mios(await asyncio.to_thread(leer_metricas, config.METRICAS_ARCHIVO), request)  # SD1c-2: el dashboard de cada uno
    filtradas = filtrar(metricas, fuente, plantilla, agente, desde, hasta)
    return {
        "filtros": {
            "aplicados": {"fuente": fuente, "plantilla": plantilla, "agente": agente, "desde": desde, "hasta": hasta},
            "disponibles": opciones_de_filtro(metricas),
        },
        **agregar(filtradas),
        "lecciones": await asyncio.to_thread(_lecciones_para_revisar, request, agente),
    }


@router.post("/lecciones/decidir")
async def decidir_leccion(request: Request):
    """Aprueba, descarta o revoca una lección (plan A6). Cuerpo: {agente, texto, estado, origen?, fecha?}.

    `estado`: "aprobada" (viaja al prompt), "descartada" (no reaparece) o "candidata" (revoca la decisión).
    422 si el cuerpo no cumple; 409 si el agente ya llegó al tope de aprobadas (hay que descartar alguna primero).
    """
    try:
        cuerpo = await request.json()
    except ValueError:
        return _rechazo(422, ["el cuerpo no es un JSON válido"])
    if not isinstance(cuerpo, dict):
        return _rechazo(422, ["el cuerpo debe ser un objeto"])
    agente, texto, estado = cuerpo.get("agente"), cuerpo.get("texto"), cuerpo.get("estado")
    motivos = []
    if agente not in lecc.AGENTES:
        motivos.append(f"«agente» debe ser uno de: {', '.join(lecc.AGENTES)}.")
    if not isinstance(texto, str) or not texto.strip():
        motivos.append("«texto» es obligatorio.")
    if estado not in lecc.ESTADOS:
        motivos.append(f"«estado» debe ser uno de: {', '.join(lecc.ESTADOS)}.")
    if motivos:
        return _rechazo(422, motivos)
    leccion = lecc.Leccion(agente, texto, str(cuerpo.get("origen") or ""), str(cuerpo.get("fecha") or ""),
                           evidencia=str(cuerpo.get("evidencia") or "")[:400], dueno=request.state.usuario.id)
    # SD1c-2: se decide sobre las lecciones de quien pide (el tope es por usuario); las de los demás no se tocan.
    async with DECIDIENDO:  # leer, cambiar y guardar sin que otra decisión se meta en el medio
        guardadas = await asyncio.to_thread(lecc.cargar, config.LECCIONES_ARCHIVO)
        mias = _mios(guardadas, request)
        ajenas = [l for l in guardadas if l not in mias]
        try:
            nuevas = lecc.decidir(mias, leccion, estado, config.LECCIONES_MAX_POR_AGENTE)
        except lecc.CupoLleno as exc:
            return _rechazo(409, [str(exc)])
        await asyncio.to_thread(lecc.guardar, config.LECCIONES_ARCHIVO, [*ajenas, *nuevas])
    return {"agente": agente, "estado": estado, "aprobadas_del_agente": sum(1 for l in nuevas if l.agente == agente and l.estado == "aprobada")}


async def _guardado_de(run_id: str, request: Request, registro: RegistroRuns) -> dict | None:
    """Un run que no está en memoria, leído sin sus fotos ni traerlo al registro; None si no existe o es de otro."""
    if registro.almacen is None or registro.obtener(run_id) is not None:
        return None
    ficha = await asyncio.to_thread(portadas.leer_guardada, registro.almacen, run_id)
    return ficha if ficha and puede_ver(ficha["dueno"], request.state.usuario) else None


@router.get("/runs/{run_id}/portada")
async def portada_de_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """E3 · Lo mínimo para dibujar el slide 1 de una pieza en «Mis piezas» (`runs/portada.py`)."""
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is not None:
        return portadas.armar(ejecucion.entrada, ejecucion.eventos, ejecucion.ajustes)
    ficha = await _guardado_de(run_id, request, registro)
    if ficha is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    return ficha["portada"]


@router.get("/runs/{run_id}/pedido")
async def pedido_de_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)) -> dict:
    """UF3 · Con qué se pidió esta pieza, para dejar el formulario igual («Hacer otra igual»)."""
    ejecucion = _del_usuario(registro.obtener(run_id), request)
    if ejecucion is not None:
        return ejecucion.entrada
    ficha = await _guardado_de(run_id, request, registro)
    if ficha is None:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    return ficha["entrada"]


_RUN_ID = re.compile(r"run_[a-z0-9_]{3,40}")


@router.delete("/runs/{run_id}")
async def borrar_run(run_id: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)) -> dict:
    """UF3 · Cancela la pieza si se está generando y borra lo que tenga. Repetirlo tras un fallo de la nube retoma."""
    es_mia = _RUN_ID.fullmatch(run_id) is not None and (
        _del_usuario(registro.obtener(run_id), request) is not None
        or await _guardado_de(run_id, request, registro) is not None
        or any(m.get("run_id") == run_id
               for m in _mios(await asyncio.to_thread(leer_metricas, config.METRICAS_ARCHIVO), request)))
    if not es_mia:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
    cupo_devuelto = await registro.olvidar_pieza(run_id)
    await asyncio.to_thread(borrar_pieza, run_id)
    portadas.olvidar(run_id)
    return {"borrada": run_id, "cupo_devuelto": cupo_devuelto}


@router.get("/runs/{run_id}/imagenes/{referencia}")
async def imagen_de_run(run_id: str, referencia: str, request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)):
    """Sirve una imagen del run (un recorte de la fuente) para que el lienzo la dibuje; 404 si no existe.

    `nosniff` impide que el navegador reinterprete los bytes, y el caché es privado: la imagen puede venir de una
    fuente con licencia sin confirmar.
    """
    ficha = await _guardado_de(run_id, request, registro)
    if ficha is not None:  # la galería pide una sola foto: no hace falta cargar el run con todas
        datos = (await asyncio.to_thread(registro.almacen.leer, clave_imagen(run_id, referencia))
                 if referencia in ficha["imagenes"] else None)
        imagen = (datos, ficha["imagenes"][referencia]) if datos is not None else None
    else:
        ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
        if ejecucion is None:
            raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")
        imagen = ejecucion.obtener_imagen(referencia)
    if imagen is None:
        raise HTTPException(status_code=404, detail=f"El run {run_id} no tiene la imagen {referencia}")
    datos, mime = imagen
    return Response(content=datos, media_type=mime, headers={
        "X-Content-Type-Options": "nosniff", "Cache-Control": "private, max-age=3600"})


@router.get("/runs/{run_id}/eventos")
async def eventos_de_run(
    run_id: str,
    request: Request,
    last_event_id: str | None = Header(default=None),  # llega como cabecera Last-Event-ID
    # EventSource no permite fijar cabeceras a mano: el cliente usa ?desde=N para pedir de nuevo lo que falta.
    desde: int | None = Query(default=None, ge=0),
    # Repetición animada de un run guardado: ritmo 1, 2 o 3 (sin él, los eventos guardados salen de golpe).
    ritmo: int | None = Query(default=None, ge=1, le=3),
    brecha_max: float = Depends(obtener_brecha_max),
    latido: float = Depends(obtener_latido),
    registro: RegistroRuns = Depends(obtener_registro_runs),
):
    """Emite por SSE los eventos de una ejecución (en vivo o grabada).

    Reanudación: manda la cabecera Last-Event-ID si viene; si no, el parámetro ?desde=N.
    Solo se reenvían los eventos con seq mayor que ese valor.
    """
    desde_seq = 0  # 0 = primera conexión, se envía todo

    # La cabecera tiene prioridad: es lo que envía el navegador al reconectar solo.
    if last_event_id is not None:
        try:
            desde_seq = int(last_event_id)
        except ValueError:
            raise HTTPException(status_code=400, detail="Last-Event-ID debe ser un entero")
        # Un seq negativo no existe en el contrato (empieza en 1).
        if desde_seq < 0:
            raise HTTPException(status_code=400, detail="Last-Event-ID no puede ser negativo")
    # Sin cabecera, se usa ?desde=N (FastAPI ya validó que sea entero >= 0).
    elif desde is not None:
        desde_seq = desde

    # Una pieza terminada que no está en memoria: los textos salen ya y las fotos se traen mientras tanto (las pide el
    # lienzo aparte). Esperar todo junto dejaba el lienzo vacío varios instantes.
    ficha = await _guardado_de(run_id, request, registro)
    if ficha is not None and ficha["terminada"]:
        registro.precargar(run_id)
        ejecucion = SimpleNamespace(eventos=ficha["eventos"], estado=EstadoRun.TERMINADA, fallo=None)
    else:
        # Primero se busca entre las ejecuciones vivas; si no está, entre las grabaciones.
        ejecucion = _del_usuario(await registro.obtener_o_cargar(run_id), request)
    if ejecucion is not None:
        # Reconexión sin nada pendiente: 204 solo si la ejecución TERMINÓ; en curso hay que esperar
        # y una fallida debe volver a entregar su error (no lleva id y pudo perderse).
        if desde_seq > 0 and desde_seq >= len(ejecucion.eventos) and ejecucion.estado == EstadoRun.TERMINADA:
            return Response(status_code=204)
        return StreamingResponse(
            flujo_vivo(ejecucion, desde_seq, latido, ritmo=ritmo, brecha_max=brecha_max),
            media_type="text/event-stream",
            headers=CABECERAS_SSE,
        )

    try:
        eventos = cargar_eventos(run_id)
    except RunNoEncontrado:
        raise HTTPException(status_code=404, detail=f"No existe la ejecución {run_id}")

    pendientes = filtrar_desde(eventos, desde_seq)
    # Reconexión sin nada pendiente: 204 le indica a EventSource que deje de reconectar.
    if desde_seq > 0 and not pendientes:
        return Response(status_code=204)

    return StreamingResponse(
        flujo_sse(pendientes, brecha_max),
        media_type="text/event-stream",
        headers=CABECERAS_SSE,
    )