"""SD1b · Entrar con Google (OAuth 2.0, flujo de código con PKCE). Adaptado del `oauth.py` de otro proyecto de Frank.

Diferencias con aquel: sin authlib ni itsdangerous (lo mismo con `httpx`, `hmac` y `secrets`, que ya están); en vez
de un solo email (`ALLOWED_EMAIL`) entra cualquiera de la lista de invitados (`Cuentas`), y la sesión no viaja
firmada en la cookie sino guardada en el servidor (se puede cerrar).

El `state` y el verificador PKCE van en una cookie corta, firmada con `SESSION_SECRET_KEY`: así el callback sabe que
lo inició este navegador (contra CSRF) sin guardar nada en el servidor. El email sale del endpoint de token de Google
por HTTPS directo (no del navegador), así que se puede confiar en él sin verificar la firma del id_token
(https://developers.google.com/identity/openid-connect/openid-connect#obtainuserinfo).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any
from urllib.parse import urlencode

import httpx

URL_AUTORIZACION = "https://accounts.google.com/o/oauth2/v2/auth"
URL_TOKEN = "https://oauth2.googleapis.com/token"
ESTADO_DURACION_SEG = 600  # 10 minutos para volver de Google


class GoogleError(Exception):
    """El ingreso con Google no se pudo completar (state inválido, Google rechazó el código, email sin verificar)."""


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).decode().rstrip("=")


def _de_b64(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def _firma(secreto: str, datos: str) -> str:
    return _b64(hmac.new(secreto.encode(), datos.encode(), hashlib.sha256).digest())


def nuevo_estado(secreto: str, ahora: float | None = None) -> tuple[str, str, str]:
    """(state, verificador PKCE, valor de la cookie firmada) para iniciar un ingreso."""
    state, verificador = secrets.token_urlsafe(24), secrets.token_urlsafe(48)
    datos = _b64(json.dumps({"s": state, "v": verificador, "t": ahora if ahora is not None else time.time()}).encode())
    return state, verificador, f"{datos}.{_firma(secreto, datos)}"


def leer_estado(secreto: str, cookie: str | None, state: str | None, ahora: float | None = None) -> str:
    """El verificador PKCE si la cookie es nuestra, no venció y su state coincide con el que volvió de Google."""
    try:
        datos, firma = (cookie or "").split(".")
        if not hmac.compare_digest(firma, _firma(secreto, datos)):
            raise GoogleError("La cookie del ingreso no es válida.")
        dato = json.loads(_de_b64(datos))
    except (ValueError, TypeError) as exc:
        raise GoogleError("La cookie del ingreso no es válida.") from exc
    if (ahora if ahora is not None else time.time()) - dato.get("t", 0) > ESTADO_DURACION_SEG:
        raise GoogleError("El ingreso tardó demasiado; prueba de nuevo.")
    if not state or not hmac.compare_digest(str(dato.get("s", "")), state):
        raise GoogleError("El ingreso no coincide con el que se inició (state).")
    return str(dato["v"])


def url_autorizacion(client_id: str, redirect_uri: str, state: str, verificador: str) -> str:
    """A dónde se manda al navegador para elegir la cuenta de Google."""
    reto = _b64(hashlib.sha256(verificador.encode()).digest())
    return URL_AUTORIZACION + "?" + urlencode({
        "client_id": client_id, "redirect_uri": redirect_uri, "response_type": "code", "scope": "openid email profile",
        "state": state, "code_challenge": reto, "code_challenge_method": "S256", "prompt": "select_account",
    })


async def email_de_codigo(codigo: str, verificador: str, redirect_uri: str, client_id: str, client_secret: str,
                          http: Any = None) -> tuple[str, str]:
    """(email, nombre) verificados por Google a partir del código del callback. `http` se inyecta en los tests."""
    datos = {"code": codigo, "client_id": client_id, "client_secret": client_secret, "redirect_uri": redirect_uri,
             "grant_type": "authorization_code", "code_verifier": verificador}
    try:
        if http is None:
            async with httpx.AsyncClient(timeout=15) as cliente:
                respuesta = await cliente.post(URL_TOKEN, data=datos)
        else:
            respuesta = await http.post(URL_TOKEN, data=datos)
    except httpx.HTTPError as exc:
        raise GoogleError("No se pudo hablar con Google.") from exc
    if respuesta.status_code != 200:
        raise GoogleError(f"Google rechazó el ingreso ({respuesta.status_code}).")
    try:
        id_token = respuesta.json()["id_token"]
        reclamos = json.loads(_de_b64(id_token.split(".")[1]))
    except (KeyError, IndexError, ValueError) as exc:
        raise GoogleError("La respuesta de Google no trae un id_token válido.") from exc
    if reclamos.get("aud") != client_id or reclamos.get("iss") not in ("https://accounts.google.com", "accounts.google.com"):
        raise GoogleError("El id_token no es para esta aplicación.")
    if not reclamos.get("email") or reclamos.get("email_verified") is not True:
        raise GoogleError("Google no confirmó el email de la cuenta.")
    return str(reclamos["email"]), str(reclamos.get("name") or "")
