"""SD2 · Rutas del dueño de la plataforma (`ADMIN_EMAILS`). Para cualquier otro usuario responden 403.

- `GET /api/admin/almacenamiento`: cuánto ocupa la plataforma en la nube (`?refrescar=1` la vuelve a medir).
- `GET /api/admin/usuarios`: cuántas personas hay, cómo crece y quién la usa.
"""
from __future__ import annotations

import asyncio

from fastapi import APIRouter, Depends, HTTPException

from app.almacen.inventario import medir
from app.api.sesion import usuario_actual
from app.cuentas import Usuario, es_admin
from app.cuentas.estadisticas import resumen_usuarios


async def solo_admin(usuario: Usuario = Depends(usuario_actual)) -> Usuario:
    if not es_admin(usuario):
        raise HTTPException(403, "Esta sección es solo para el administrador de la plataforma.")
    return usuario


router_admin = APIRouter(prefix="/api/admin", dependencies=[Depends(solo_admin)])


@router_admin.get("/almacenamiento")
async def almacenamiento(refrescar: bool = False) -> dict:
    return await asyncio.to_thread(medir, refrescar)


@router_admin.get("/usuarios")
async def usuarios() -> dict:
    return await asyncio.to_thread(resumen_usuarios)
