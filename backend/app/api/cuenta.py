"""SD1e · «Mi cuenta»: perfil, ingreso y seguridad, plan (campo abierto) y privacidad.

- `GET /api/cuenta`: la ficha del usuario (perfil, si tiene contraseña, plan) y qué secciones están disponibles.
- `PATCH /api/cuenta`: nombre, idioma o país.
- `PUT /api/cuenta/marca`: su marca (firma y estilo de partida de cada pieza).
- `POST /api/cuenta/clave`: crear (si entró solo con Google) o cambiar la contraseña (pide la actual).
- `POST /api/cuenta/cerrar-otras`: cierra la sesión en los otros dispositivos.
- `GET /api/cuenta/exportar`: descarga sus datos (LGPD / Ley 25.326): perfil, métricas y rechazos.
- `DELETE /api/cuenta`: borra la cuenta y todo lo que creó; hay que confirmar escribiendo el email.

Con CUENTAS=0 no hay cuenta que editar: las rutas que cambian algo responden 409.
"""
from __future__ import annotations

import asyncio
import json
import time

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import JSONResponse

from app import config
from app.agentes import lecciones
from app.api.rutas import DECIDIENDO, _mios
from app.api.sesion import obtener_cuentas, usuario_actual
from app.cuentas import DUENO_LOCAL, CuentaError, Usuario, es_admin
from app.cuentas.borrado import borrar_rastro
from app.cuentas.cupo import aplica_cupo, es_exento, obtener_cupos
from app.cuentas.marca import validar_marca
from app.resolution import cargar_fichas
from app.runs.metricas import leer_metricas
from app.runs.portada import olvidar_de as olvidar_portadas
from app.runs.registro import RegistroRuns, obtener_registro_runs
from app.runs.rechazos import leer_rechazos

router_cuenta = APIRouter(prefix="/api/cuenta", dependencies=[Depends(usuario_actual)])


def _editable(request: Request) -> Usuario:
    usuario: Usuario = request.state.usuario
    if not config.CUENTAS or usuario.id == DUENO_LOCAL:
        raise HTTPException(409, "Sin cuentas encendidas no hay perfil que editar.")
    return usuario


async def _cuerpo(request: Request) -> dict:
    try:
        cuerpo = await request.json()
    except ValueError:
        cuerpo = None
    if not isinstance(cuerpo, dict):
        raise HTTPException(422, "El cuerpo debe ser un objeto JSON.")
    return cuerpo


def _texto(cuerpo: dict, campo: str) -> str | None:
    valor = cuerpo.get(campo)
    if valor is not None and not isinstance(valor, str):
        raise HTTPException(422, f"`{campo}` debe ser texto.")
    return valor


@router_cuenta.get("")
async def ver_cuenta(request: Request) -> dict:
    usuario: Usuario = request.state.usuario
    # El cobro todavía no existe: la sección se muestra como «Próximamente» con el plan actual.
    cobro = {"disponible": False, "plan": usuario.plan, "uso": None}
    if aplica_cupo():  # SD3b: «N de 5 en las últimas 24 h»
        uso = await asyncio.to_thread(obtener_cupos().uso, usuario.id, es_exento(usuario.email))
        cobro["uso"] = uso.publico()
    return {"usuario": usuario.perfil(), "editable": bool(config.CUENTAS) and usuario.id != DUENO_LOCAL,
            "cobro": cobro}


@router_cuenta.patch("")
async def editar_cuenta(request: Request) -> dict:
    usuario = _editable(request)
    cuerpo = await _cuerpo(request)
    try:
        nuevo = await asyncio.to_thread(obtener_cuentas().actualizar_perfil, usuario.id, _texto(cuerpo, "nombre"),
                                        _texto(cuerpo, "idioma"), _texto(cuerpo, "pais"))
    except CuentaError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"usuario": nuevo.perfil()}


@router_cuenta.put("/marca")
async def guardar_marca(request: Request) -> dict:
    usuario = _editable(request)
    try:
        marca = validar_marca(await _cuerpo(request), cargar_fichas())
        nuevo = await asyncio.to_thread(obtener_cuentas().guardar_marca, usuario.id, marca)
    except CuentaError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"usuario": nuevo.perfil()}


@router_cuenta.post("/clave")
async def cambiar_clave(request: Request) -> dict:
    usuario = _editable(request)
    cuerpo = await _cuerpo(request)
    nueva = _texto(cuerpo, "nueva")
    if not nueva:
        raise HTTPException(422, "Falta la contraseña nueva.")
    try:
        nuevo = await asyncio.to_thread(obtener_cuentas().cambiar_clave, usuario.id, _texto(cuerpo, "actual") or "",
                                        nueva)
    except CuentaError as exc:
        raise HTTPException(422 if "caracteres" in str(exc) else 403, str(exc)) from exc
    return {"usuario": nuevo.perfil()}


@router_cuenta.post("/cerrar-otras")
async def cerrar_otras(request: Request) -> dict:
    usuario = _editable(request)
    token = request.cookies.get(config.SESION_COOKIE)
    cerradas = await asyncio.to_thread(obtener_cuentas().cerrar_otras_sesiones, usuario.id, token)
    return {"cerradas": cerradas}


@router_cuenta.get("/exportar")
async def exportar_datos(request: Request) -> Response:
    usuario: Usuario = request.state.usuario
    datos = {
        "exportado": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "perfil": usuario.perfil(),
        "metricas": _mios(await asyncio.to_thread(leer_metricas, config.METRICAS_ARCHIVO), request),
        "rechazos": _mios(await asyncio.to_thread(leer_rechazos, config.RECHAZOS_ARCHIVO), request),
    }
    cuerpo = json.dumps(datos, ensure_ascii=False, indent=1, default=str)
    return Response(cuerpo, media_type="application/json",
                    headers={"Content-Disposition": 'attachment; filename="fidalia-mis-datos.json"'})


@router_cuenta.delete("")
async def eliminar_cuenta(request: Request, registro: RegistroRuns = Depends(obtener_registro_runs)) -> JSONResponse:
    usuario = _editable(request)
    cuerpo = await _cuerpo(request)
    if (_texto(cuerpo, "confirmar") or "").strip().casefold() != usuario.email:
        raise HTTPException(422, "Para eliminar la cuenta escribe tu email exactamente.")
    if es_admin(usuario):  # un clic no puede dejar a la plataforma sin administrador ni borrar su historia
        raise HTTPException(409, "Esta cuenta administra la plataforma: no se puede eliminar desde aquí.")
    # La cuenta se borra al final: si la nube falla antes, sigue existiendo y se puede reintentar.
    abiertos = await registro.olvidar(usuario.id)
    olvidar_portadas(usuario.id)
    await asyncio.to_thread(borrar_rastro, usuario.id, abiertos)
    async with DECIDIENDO:
        await asyncio.to_thread(lecciones.borrar_de, config.LECCIONES_ARCHIVO, usuario.id)
    await asyncio.to_thread(obtener_cuentas().eliminar, usuario.id)
    respuesta = JSONResponse({"eliminada": True})
    respuesta.delete_cookie(config.SESION_COOKIE, path="/")
    return respuesta
