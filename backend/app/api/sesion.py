"""SD1b · Rutas de sesión y la dependencia `usuario_actual` que protege el resto de /api.

- `GET /api/sesion`: quién soy (401 si no hay sesión). El frontend la llama al arrancar.
- `POST /api/sesion`: entrar con email y contraseña de respaldo.
- `DELETE /api/sesion`: salir (la sesión queda cerrada en el servidor, no solo se borra la cookie).
- `POST /api/sesion/registro`: crear la cuenta con email, nombre y contraseña (si `REGISTRO_ABIERTO`).
- `POST /api/sesion/recuperar`: manda por email un enlace para poner una contraseña nueva; `POST /api/sesion/clave-nueva`
  la guarda con el código de ese enlace.
- `POST /api/sesion/confirmar`: confirma el email con el código de 6 números; `POST /api/sesion/confirmar/reenviar`
  manda otro. Hasta confirmar, el resto de /api responde 403 (solo si el correo está configurado).
- `GET /api/sesion/google` → Google → `GET /api/sesion/google/callback`: entrar con Google; sin cuenta, la crea
  (si `REGISTRO_ABIERTO`), y una cuenta sin verificar con ese email pasa a ser del dueño real del email.

Con `CUENTAS=0` (desarrollo local y tests) no se pide nada: todo es del usuario fijo `local`.
"""
from __future__ import annotations

import asyncio
import logging

from fastapi import APIRouter, BackgroundTasks, HTTPException, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response
from starlette.background import BackgroundTask

from app import config
from app.almacen import AlmacenError, crear_almacen
from app.cuentas import (
    CONFIRMAR_DURACION_SEG, DUENO_LOCAL, RECUPERAR_DURACION_SEG, CuentaError, Cuentas, Usuario, falta_confirmar,
)
from app import correo
from app.cuentas import google, limite_registro

_log = logging.getLogger(__name__)
router_sesion = APIRouter(prefix="/api/sesion")

USUARIO_LOCAL = Usuario(DUENO_LOCAL, "local@localhost", "Local", "", 0.0)
COOKIE_ESTADO = "mcc_google"
DURACION_COOKIE = 14 * 24 * 3600


def obtener_cuentas() -> Cuentas:
    return Cuentas(crear_almacen())


async def usuario_actual(request: Request) -> Usuario:
    """El dueño de la sesión del pedido; 401 si no hay y 403 si todavía no confirmó su email."""
    usuario = await _usuario_de_la_sesion(request)
    if falta_confirmar(usuario):
        raise HTTPException(403, "Confirmá tu email para continuar.")
    return usuario


async def _usuario_de_la_sesion(request: Request) -> Usuario:
    """Quién entró, haya confirmado o no su email. Con CUENTAS=0, el usuario fijo `local`."""
    if not config.CUENTAS:
        usuario = USUARIO_LOCAL
    else:
        token = request.cookies.get(config.SESION_COOKIE)
        usuario = await asyncio.to_thread(obtener_cuentas().usuario_de_sesion, token)
        if usuario is None:
            raise HTTPException(401, "Iniciá sesión para continuar.")
    request.state.usuario = usuario  # SD1c: las rutas lo leen para filtrar lo que es de cada uno
    return usuario


def _poner_cookie(respuesta: Response, request: Request, nombre: str, valor: str, max_age: int) -> None:
    respuesta.set_cookie(nombre, valor, max_age=max_age, path="/", httponly=True, samesite="lax",
                         secure=request.url.scheme == "https")


def _base(request: Request) -> str:
    return config.URL_PUBLICA or str(request.base_url).rstrip("/")


def _google_listo() -> bool:
    return bool(config.GOOGLE_CLIENT_ID and config.GOOGLE_CLIENT_SECRET and config.SESSION_SECRET_KEY)


@router_sesion.get("")
async def quien_soy(request: Request) -> dict:
    """Quién entró y qué ofrece la pantalla de ingreso. Sin sesión responde 200 con `usuario: null`."""
    try:
        usuario = (await _usuario_de_la_sesion(request)).publico()
    except HTTPException:
        usuario = None
    return {"usuario": usuario, **_opciones()}


def _opciones() -> dict:
    """Qué ofrece la pantalla de ingreso (también sin sesión)."""
    return {"cuentas": config.CUENTAS, "google": _google_listo(), "registro": config.REGISTRO_ABIERTO,
            "recuperar": correo.configurado()}


@router_sesion.post("")
async def entrar(request: Request) -> JSONResponse:
    try:
        cuerpo = await request.json()
    except ValueError:
        cuerpo = None
    if not isinstance(cuerpo, dict) or not isinstance(cuerpo.get("email"), str) or not isinstance(cuerpo.get("clave"), str):
        raise HTTPException(422, "Faltan el email o la contraseña.")
    cuentas = obtener_cuentas()
    usuario = await asyncio.to_thread(cuentas.autenticar, cuerpo["email"], cuerpo["clave"])
    if usuario is None:
        raise HTTPException(401, "El email o la contraseña no son correctos.")
    token = await asyncio.to_thread(cuentas.abrir_sesion, usuario)
    respuesta = JSONResponse({"usuario": usuario.publico()}, background=_tarea_confirmacion(usuario))
    _poner_cookie(respuesta, request, config.SESION_COOKIE, token, DURACION_COOKIE)
    return respuesta


@router_sesion.post("/registro", status_code=201)
async def registrarse(request: Request) -> JSONResponse:
    """Crea la cuenta y deja la sesión abierta. 403 si el registro está cerrado; 409 si el email ya tiene cuenta;
    422 si falta un dato o la contraseña es corta. La cuenta queda sin verificar hasta escribir el código que le
    mandamos (o entrar con Google)."""
    if not config.REGISTRO_ABIERTO:
        raise HTTPException(403, "El registro está cerrado: pedí una invitación.")
    try:
        cuerpo = await request.json()
    except ValueError:
        cuerpo = None
    if not isinstance(cuerpo, dict) or not all(isinstance(cuerpo.get(k), str) for k in ("email", "clave")):
        raise HTTPException(422, "Faltan el email o la contraseña.")
    ip = limite_registro.ip_de(request)
    if (motivo := limite_registro.LIMITE.motivo(ip)) is not None:
        raise HTTPException(429, motivo)
    cuentas = obtener_cuentas()
    try:
        usuario = await asyncio.to_thread(cuentas.crear_usuario, cuerpo["email"], str(cuerpo.get("nombre") or ""),
                                          cuerpo["clave"], False, str(cuerpo.get("idioma") or ""))
    except CuentaError as exc:
        raise HTTPException(409 if "Ya existe" in str(exc) else 422, str(exc)) from exc
    limite_registro.LIMITE.anotar(ip)  # solo cuentan las cuentas creadas: cada una manda un email
    token = await asyncio.to_thread(cuentas.abrir_sesion, usuario)
    respuesta = JSONResponse({"usuario": usuario.publico()}, status_code=201, background=_tarea_confirmacion(usuario))
    _poner_cookie(respuesta, request, config.SESION_COOKIE, token, DURACION_COOKIE)
    return respuesta


async def _cuerpo_con(request: Request, *campos: str) -> list[str]:
    try:
        cuerpo = await request.json()
    except ValueError:
        cuerpo = None
    if not isinstance(cuerpo, dict) or not all(isinstance(cuerpo.get(c), str) for c in campos):
        raise HTTPException(422, "Faltan datos.")
    return [cuerpo[c] for c in campos]


# El email para recuperar la contraseña: asunto, saludo, qué pidió, cuánto vale el enlace, botón y pie.
_RECUPERACION = {
    "es": ("Poné una contraseña nueva", "Hola", "Pediste cambiar tu contraseña. Tocá el botón para elegir una nueva.",
           "El enlace vale {} minutos y se puede usar una sola vez.", "Elegir contraseña nueva",
           "¿No fuiste vos? Ignorá este mensaje: tu contraseña sigue igual."),
    "pt-BR": ("Crie uma nova senha", "Olá", "Você pediu para trocar sua senha. Toque no botão para escolher uma nova.",
              "O link vale por {} minutos e só pode ser usado uma vez.", "Escolher nova senha",
              "Não foi você? Ignore esta mensagem: sua senha continua a mesma."),
}


def _mandar_recuperacion(email: str) -> None:
    try:
        if (pedido := obtener_cuentas().pedir_recuperacion(email)) is None:
            return
        usuario, codigo = pedido
        asunto, hola, pediste, vale, boton, pie = _RECUPERACION.get(usuario.idioma, _RECUPERACION["es"])
        correo.enviar(correo.armar(
            usuario.email, asunto, [f"{hola}, {usuario.nombre}:" if usuario.verificado else f"{hola}:", pediste, vale.format(RECUPERAR_DURACION_SEG // 60)],
            (boton, f"{correo.base()}/#/clave/{codigo}"), pie, usuario.idioma))
    except (correo.CorreoError, AlmacenError) as exc:
        _log.error("No salió el correo para recuperar la contraseña: %s", exc)


# El email con el código: asunto (el código adentro: se lee en la notificación), saludo, código, cuánto vale y pie.
# Sin el nombre: lo escribió quien se registró, que todavía no probó que esa casilla es suya.
_CONFIRMACION = {
    "es": ("{} es tu código de Fidalia", "Hola:", "Tu código para confirmar tu email es:",
           "Escribilo en la pantalla donde creaste tu cuenta. Vale {} minutos.",
           "¿No creaste una cuenta? Ignorá este mensaje y no le pases el código a nadie."),
    "pt-BR": ("{} é o seu código da Fidalia", "Olá:", "Seu código para confirmar seu e-mail é:",
              "Digite-o na tela onde você criou sua conta. Vale por {} minutos.",
              "Não criou uma conta? Ignore esta mensagem e não passe o código a ninguém."),
}


def _mandar_confirmacion(usuario: Usuario, solo_si_falta: bool = False) -> None:
    """CuentaError si pidió demasiados; CorreoError si no salió."""
    if (codigo := obtener_cuentas().pedir_confirmacion(usuario.id, solo_si_falta)) is None:
        return
    asunto, hola, tu_codigo, vale, pie = _CONFIRMACION.get(usuario.idioma, _CONFIRMACION["es"])
    correo.enviar(correo.armar(usuario.email, asunto.format(codigo),
                               [hola, tu_codigo, codigo, vale.format(CONFIRMAR_DURACION_SEG // 60)],
                               pie=pie, idioma=usuario.idioma, codigo=codigo))


def _tarea_confirmacion(usuario: Usuario) -> BackgroundTask | None:
    """Tras responder, manda el código a quien todavía no confirmó. Si no sale, la pantalla ofrece reenviarlo."""
    def mandar() -> None:
        try:
            _mandar_confirmacion(usuario, solo_si_falta=True)
        except (CuentaError, correo.CorreoError, AlmacenError) as exc:
            _log.error("No salió el código para confirmar el email: %s", exc)

    return BackgroundTask(mandar) if falta_confirmar(usuario) else None


@router_sesion.post("/confirmar")
async def confirmar_email(request: Request) -> dict:
    """Confirma el email con el código. Pide la sesión de esa cuenta: 422 si el código no vale."""
    usuario = await _usuario_de_la_sesion(request)
    [codigo] = await _cuerpo_con(request, "codigo")
    try:
        usuario = await asyncio.to_thread(obtener_cuentas().confirmar_email, usuario.id, codigo[:40])
    except CuentaError as exc:
        raise HTTPException(422, str(exc)) from exc
    return {"usuario": usuario.publico()}


@router_sesion.post("/confirmar/reenviar", status_code=202)
async def reenviar_confirmacion(request: Request) -> dict:
    """Manda otro código (el anterior deja de valer). 429 si pidió demasiados, 503 si el correo no salió."""
    usuario = await _usuario_de_la_sesion(request)
    if not falta_confirmar(usuario):
        raise HTTPException(409, "Tu email ya está confirmado.")
    try:
        await asyncio.to_thread(_mandar_confirmacion, usuario)
    except CuentaError as exc:
        raise HTTPException(429, str(exc)) from exc
    except correo.CorreoError as exc:
        _log.error("No salió el código para confirmar el email: %s", exc)
        raise HTTPException(503, "No pudimos mandar el email. Probá de nuevo en un minuto.") from exc
    return {"ok": True}


@router_sesion.post("/recuperar", status_code=202)
async def pedir_recuperacion(request: Request, tareas: BackgroundTasks) -> dict:
    """Responde siempre igual y al instante, exista o no la cuenta: no revela quién está registrado."""
    [email] = await _cuerpo_con(request, "email")
    if not correo.configurado():
        raise HTTPException(503, "Todavía no podemos mandar emails.")
    tareas.add_task(_mandar_recuperacion, email[:320])
    return {"ok": True}


@router_sesion.post("/clave-nueva")
async def poner_clave_nueva(request: Request) -> JSONResponse:
    """Cambia la contraseña con el código del email y deja la sesión abierta. 422 si el código no vale."""
    codigo, clave = await _cuerpo_con(request, "codigo", "clave")
    cuentas = obtener_cuentas()
    try:
        usuario = await asyncio.to_thread(cuentas.recuperar, codigo, clave)
    except CuentaError as exc:
        raise HTTPException(422, str(exc)) from exc
    token = await asyncio.to_thread(cuentas.abrir_sesion, usuario)
    respuesta = JSONResponse({"usuario": usuario.publico()})
    _poner_cookie(respuesta, request, config.SESION_COOKIE, token, DURACION_COOKIE)
    return respuesta


@router_sesion.delete("")
async def salir(request: Request) -> JSONResponse:
    await asyncio.to_thread(obtener_cuentas().cerrar_sesion, request.cookies.get(config.SESION_COOKIE))
    respuesta = JSONResponse({"ok": True})
    respuesta.delete_cookie(config.SESION_COOKIE, path="/")
    return respuesta


@router_sesion.get("/google")
async def google_iniciar(request: Request) -> RedirectResponse:
    if not _google_listo():
        raise HTTPException(503, "El ingreso con Google no está configurado (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET y "
                                 "SESSION_SECRET_KEY en el .env).")
    state, verificador, cookie = google.nuevo_estado(config.SESSION_SECRET_KEY)
    url = google.url_autorizacion(config.GOOGLE_CLIENT_ID, _base(request) + "/api/sesion/google/callback", state,
                                  verificador)
    respuesta = RedirectResponse(url, status_code=302)
    _poner_cookie(respuesta, request, COOKIE_ESTADO, cookie, google.ESTADO_DURACION_SEG)
    return respuesta


@router_sesion.get("/google/callback")
async def google_volver(request: Request, code: str = "", state: str = "", error: str = "") -> RedirectResponse:
    """Vuelve de Google: comprueba el state, canjea el código y abre la sesión si el email está invitado.
    Siempre redirige a la app; un problema va como `?ingreso=<motivo>` para que la pantalla lo explique."""
    def a_la_app(motivo: str | None = None) -> RedirectResponse:
        respuesta = RedirectResponse("/" + (f"?ingreso={motivo}" if motivo else ""), status_code=302)
        respuesta.delete_cookie(COOKIE_ESTADO, path="/")
        return respuesta

    if error or not code or not _google_listo():
        return a_la_app("cancelado")
    try:
        verificador = google.leer_estado(config.SESSION_SECRET_KEY, request.cookies.get(COOKIE_ESTADO), state)
        email, _nombre = await google.email_de_codigo(
            code, verificador, _base(request) + "/api/sesion/google/callback",
            config.GOOGLE_CLIENT_ID, config.GOOGLE_CLIENT_SECRET, http=getattr(request.app.state, "http_google", None),
        )
    except google.GoogleError:
        return a_la_app("fallo")
    cuentas = obtener_cuentas()
    usuario = await asyncio.to_thread(cuentas.entrar_con_google, email, _nombre, config.REGISTRO_ABIERTO)
    if usuario is None:
        return a_la_app("no_habilitado")
    token = await asyncio.to_thread(cuentas.abrir_sesion, usuario)
    respuesta = a_la_app()
    _poner_cookie(respuesta, request, config.SESION_COOKIE, token, DURACION_COOKIE)
    return respuesta
