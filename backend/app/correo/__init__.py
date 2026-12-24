"""SD4 · Emails de la plataforma (recuperar la contraseña, videos por vencer), por SMTP estándar.

Sirve cualquier proveedor: Gmail con contraseña de aplicación, OCI Email Delivery, etc. Las credenciales van SOLO en el
`.env` de la raíz (`SMTP_*`); sin ellas no se envía nada y la pantalla no ofrece lo que depende del correo.
"""
from __future__ import annotations

import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, formatdate, make_msgid
from html import escape

from app import config

_TIMEOUT_SEG = 20


class CorreoError(Exception):
    """El correo no salió. El mensaje nunca incluye credenciales ni el destinatario."""


def configurado() -> bool:
    return bool(config.SMTP_SERVIDOR and config.SMTP_USUARIO and config.SMTP_CLAVE and config.CORREO_REMITENTE)


def aviso_sin_url_publica() -> str | None:
    """Con el correo configurado pero sin `URL_PUBLICA`, los enlaces de los emails abrirían localhost: se avisa al
    arrancar (en local no importa; en el despliegue sí). None si no hay nada que avisar."""
    if configurado() and not config.URL_PUBLICA:
        return ("El correo está configurado pero falta URL_PUBLICA: los enlaces de los emails (recuperar la contraseña) "
                "abrirían http://localhost:8000. En el despliegue, poné la dirección pública en el .env.")
    return None


def base() -> str:
    """La dirección pública para los enlaces. Nunca la del pedido: quien pide podría falsear el `Host` y hacer que el
    enlace para cambiar la contraseña apunte a su propio sitio."""
    return config.URL_PUBLICA or "http://localhost:8000"


def armar(para: str, asunto: str, parrafos: list[str], boton: tuple[str, str] | None = None, pie: str = "", idioma: str = "es",
          codigo: str = "") -> EmailMessage:
    """El mensaje en texto y en HTML con los mismos contenidos. `boton`: (texto, dirección). `codigo`: el párrafo que es
    solo eso va grande y espaciado."""
    m = EmailMessage()
    try:
        m["Subject"], m["To"] = asunto, para
        m["From"] = formataddr((config.CORREO_NOMBRE, config.CORREO_REMITENTE))
    except ValueError as exc:  # un salto de línea en una cabecera
        raise CorreoError("Los datos del correo no son válidos.") from exc
    m["Date"], m["Message-ID"] = formatdate(localtime=True), make_msgid(domain=config.CORREO_REMITENTE.split("@")[-1])
    m["Auto-Submitted"] = "auto-generated"  # que no contesten los respondedores automáticos
    texto = [*parrafos, *([f"{boton[0]}: {boton[1]}"] if boton else []), *([pie] if pie else [])]
    m.set_content("\n\n".join(texto) + f"\n\n{config.CORREO_NOMBRE}\n")
    normal, grande = "font-size:16px;line-height:1.55", "font-size:34px;line-height:1.3;font-weight:bold;letter-spacing:6px"
    cuerpo = "".join(f'<p style="margin:0 0 16px;{grande if p == codigo else normal};color:#f4f6fb">{escape(p).replace(chr(10), "<br>")}</p>'
                     for p in parrafos)
    if boton:
        cuerpo += (f'<p style="margin:24px 0"><a href="{escape(boton[1], quote=True)}" style="display:inline-block;padding:14px 24px;'
                   f'border-radius:8px;background:#8b5cf6;color:#ffffff;font-size:16px;font-weight:bold;text-decoration:none">{escape(boton[0])}</a></p>')
    if pie:
        cuerpo += f'<p style="margin:0;font-size:13px;line-height:1.5;color:#9aa3b5">{escape(pie)}</p>'
    m.add_alternative(
        f'<!doctype html><html lang="{escape(idioma, quote=True)}"><body style="margin:0;padding:24px 12px;background:#0a0d18;font-family:Arial,sans-serif">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#141726;'
        'border-top:3px solid #8b5cf6;border-radius:12px"><tr><td style="padding:32px 28px">'
        f'<p style="margin:0 0 24px;font-size:22px;font-weight:bold;color:#a78bfa">{escape(config.CORREO_NOMBRE)}</p>'
        f'{cuerpo}</td></tr></table></td></tr></table></body></html>', subtype="html")
    return m


def enviar(mensaje: EmailMessage) -> None:
    """Envía por SMTP con conexión cifrada (465: directa; otro puerto: STARTTLS, obligatorio). Bloquea: en un hilo."""
    if not configurado():
        raise CorreoError("El correo no está configurado.")
    contexto = ssl.create_default_context()
    try:
        if config.SMTP_PUERTO == 465:
            servidor = smtplib.SMTP_SSL(config.SMTP_SERVIDOR, 465, timeout=_TIMEOUT_SEG, context=contexto)
        else:
            servidor = smtplib.SMTP(config.SMTP_SERVIDOR, config.SMTP_PUERTO, timeout=_TIMEOUT_SEG)
        with servidor:
            if config.SMTP_PUERTO != 465:
                servidor.starttls(context=contexto)
            servidor.login(config.SMTP_USUARIO, config.SMTP_CLAVE)
            servidor.send_message(mensaje)
    except smtplib.SMTPAuthenticationError as exc:
        raise CorreoError("El servidor de correo rechazó el usuario o la clave.") from exc
    except (smtplib.SMTPException, OSError) as exc:
        raise CorreoError(f"El correo no salió ({type(exc).__name__}).") from exc
