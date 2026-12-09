"""SD1 · Cuentas: usuarios (creados por invitación) y sesiones, guardados en el almacén.

Pensado como Object Storage (igual que los runs): `cuentas/usuarios.json` es un objeto chico con todos los usuarios
(un piloto de pocas cuentas, creadas a mano con `python -m app.cuentas.crear_usuario`), y cada sesión es su propio
objeto `cuentas/sesiones/<sha256 del token>.json`. El token solo viaja en la cookie: en el almacén queda su hash, así
que leer el almacén no alcanza para entrar como otro.
"""
from __future__ import annotations

import functools
import hashlib
import json
import re
import secrets
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, replace
from pathlib import Path

from app.almacen import Almacen
from app.cuentas import claves

CLAVE_USUARIOS = "cuentas/usuarios.json"
PREFIJO_SESIONES = "cuentas/sesiones/"
SESION_DURACION_SEG = 14 * 24 * 3600  # dos semanas: un piloto no debería tener que entrar todos los días
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")


class CuentaError(ValueError):
    """Un dato de la cuenta no es válido (email, contraseña, usuario repetido)."""


@dataclass(frozen=True)
class Usuario:
    id: str
    email: str
    nombre: str
    hash_clave: str
    creado: float
    # SD1d: True si el email está probado (lo confirmó Google o lo invitó una persona). Una cuenta creada sola con
    # contraseña queda en False hasta que alguien entra con Google con ese email (ver `entrar_con_google`).
    verificado: bool = True

    def publico(self) -> dict:
        """Lo que se puede mostrar o devolver por la API (nunca el hash)."""
        return {"id": self.id, "email": self.email, "nombre": self.nombre}


DUENO_LOCAL = "local"  # dueño de lo creado con CUENTAS=0 y de los datos anteriores a SD1


def puede_ver(dueno: str | None, usuario: Usuario) -> bool:
    """SD1c · La única regla de acceso: con CUENTAS=0 todo es de todos; con CUENTAS=1, cada uno lo suyo, y lo que
    no tiene dueño (anterior a las cuentas) es del email de `CUENTAS_DUENO_LEGADO`."""
    from app import config

    if not config.CUENTAS:
        return True
    dueno = dueno or DUENO_LOCAL
    if dueno == usuario.id:
        return True
    legado = config.CUENTAS_DUENO_LEGADO
    return dueno == DUENO_LOCAL and bool(legado) and usuario.email == legado


def visible_para(dueno_id: str) -> Callable[[str], bool] | None:
    """`puede_ver` para el dueño de un run (el orquestador tiene su id, no el usuario): qué datos guardados le tocan.
    None con CUENTAS=0 (todo)."""
    from app import config
    from app.almacen import crear_almacen

    if not config.CUENTAS:
        return None
    usuario = Cuentas(crear_almacen()).buscar(dueno_id)
    if usuario is None:  # sin cuenta (p. ej. «local»): solo lo que tenga exactamente ese dueño
        return lambda dueno: (dueno or DUENO_LOCAL) == dueno_id
    return lambda dueno: puede_ver(dueno, usuario)


def carpeta_fuentes(usuario: Usuario) -> Path:
    """SD1c-3 · Dónde están las fuentes de un usuario. La carpeta de siempre para CUENTAS=0 y para el dueño legado
    (sus fuentes de antes siguen ahí); para los demás, `usuarios/<id>/` adentro: nadie ve los archivos de otro."""
    from app import config

    if puede_ver(DUENO_LOCAL, usuario):
        return config.FUENTES_DIR
    return config.FUENTES_DIR / "usuarios" / usuario.id


def carpeta_fuentes_de(dueno_id: str) -> Path:
    """`carpeta_fuentes` a partir del id del dueño de un run (lo que tiene el orquestador)."""
    from app import config
    from app.almacen import crear_almacen

    if not config.CUENTAS:
        return config.FUENTES_DIR
    usuario = Cuentas(crear_almacen()).buscar(dueno_id)
    return carpeta_fuentes(usuario) if usuario else config.FUENTES_DIR / "usuarios" / dueno_id


def _normalizar_email(email: str) -> str:
    email = (email or "").strip().casefold()
    if not _EMAIL.fullmatch(email):
        raise CuentaError("El email no es válido.")
    return email


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


@functools.cache
def _hash_falso() -> str:
    return claves.hashear(secrets.token_urlsafe(16))


class Cuentas:
    """Usuarios y sesiones sobre un `Almacen`. `reloj` se inyecta para probar vencimientos sin esperar."""

    def __init__(self, almacen: Almacen, reloj: Callable[[], float] = time.time):
        self.almacen, self.reloj = almacen, reloj

    # ---- usuarios ----

    def _usuarios(self) -> list[Usuario]:
        datos = self.almacen.leer(CLAVE_USUARIOS)
        return [Usuario(**u) for u in json.loads(datos)] if datos else []

    def _guardar(self, usuarios: list[Usuario]) -> None:
        self.almacen.guardar(CLAVE_USUARIOS, json.dumps([asdict(u) for u in usuarios], indent=1).encode(),
                             "application/json")

    def crear_usuario(self, email: str, nombre: str, clave: str | None = None, verificado: bool = True) -> Usuario:
        """Crea una cuenta. Sin `clave` solo puede entrar con Google (el email es la llave). Invitada por una persona
        o creada por Google: `verificado`; registrada sola con contraseña: `verificado=False`."""
        email = _normalizar_email(email)
        usuarios = self._usuarios()
        if any(u.email == email for u in usuarios):
            raise CuentaError(f"Ya existe una cuenta con {email}.")
        try:
            hash_clave = claves.hashear(clave) if clave else ""  # "" nunca verifica: sin contraseña
        except ValueError as exc:
            raise CuentaError(str(exc)) from exc
        nuevo = Usuario(f"u_{secrets.token_hex(4)}", email, (nombre or "").strip() or email.split("@")[0], hash_clave,
                        self.reloj(), verificado)
        self._guardar([*usuarios, nuevo])
        return nuevo

    def entrar_con_google(self, email: str, nombre: str, registro_abierto: bool) -> Usuario | None:
        """El usuario para un email que Google ya verificó. Sin cuenta: se crea (verificada) si el registro está
        abierto; si no, None. Con una cuenta SIN verificar (creada con contraseña por cualquiera): Google prueba que
        este es el dueño, así que la cuenta queda verificada y la contraseña se anula (si la puso un impostor, ya no
        le sirve)."""
        usuarios = self._usuarios()
        email = _normalizar_email(email)
        existente = next((u for u in usuarios if u.email == email), None)
        if existente is None:
            return self.crear_usuario(email, nombre, verificado=True) if registro_abierto else None
        if existente.verificado:
            return existente
        confirmado = replace(existente, verificado=True, hash_clave="")
        self._guardar([confirmado if u is existente else u for u in usuarios])
        return confirmado

    def buscar(self, usuario_id: str) -> Usuario | None:
        return next((u for u in self._usuarios() if u.id == usuario_id), None)

    def quitar_usuario(self, email: str) -> Usuario:
        """Saca a un invitado (ya no puede entrar: sus sesiones dejan de valer porque su usuario no existe).
        Sus datos (runs, métricas) no se borran."""
        email = _normalizar_email(email)
        usuarios = self._usuarios()
        quitado = next((u for u in usuarios if u.email == email), None)
        if quitado is None:
            raise CuentaError(f"No hay ninguna cuenta con {email}.")
        self._guardar([u for u in usuarios if u is not quitado])
        return quitado

    def invitado(self, email: str) -> Usuario | None:
        """El usuario invitado con ese email (para Google: el email ya lo verificó Google), o None."""
        try:
            email = _normalizar_email(email)
        except CuentaError:
            return None
        return next((u for u in self._usuarios() if u.email == email), None)

    def autenticar(self, email: str, clave: str) -> Usuario | None:
        """El usuario si el email y la contraseña coinciden; None si no (sin decir cuál de los dos falló)."""
        try:
            email = _normalizar_email(email)
        except CuentaError:
            return None
        usuario = next((u for u in self._usuarios() if u.email == email), None)
        if usuario is None:
            claves.verificar(clave, _hash_falso())  # un scrypt igual: el tiempo no revela si el email existe
            return None
        return usuario if claves.verificar(clave, usuario.hash_clave) else None

    # ---- sesiones ----

    def abrir_sesion(self, usuario: Usuario) -> str:
        """Un token nuevo (va en la cookie). En el almacén queda solo su hash y el vencimiento."""
        token = secrets.token_urlsafe(32)
        dato = {"usuario": usuario.id, "vence": self.reloj() + SESION_DURACION_SEG}
        self.almacen.guardar(PREFIJO_SESIONES + _hash_token(token) + ".json", json.dumps(dato).encode(),
                             "application/json")
        return token

    def usuario_de_sesion(self, token: str | None) -> Usuario | None:
        """El dueño de una sesión vigente, o None (sin token, desconocida, vencida o cerrada)."""
        if not token or len(token) > 200:
            return None
        datos = self.almacen.leer(PREFIJO_SESIONES + _hash_token(token) + ".json")
        if not datos:
            return None
        dato = json.loads(datos)
        if dato.get("cerrada") or dato.get("vence", 0) <= self.reloj():
            return None
        return self.buscar(dato.get("usuario", ""))

    def cerrar_sesion(self, token: str | None) -> None:
        """La sesión deja de valer. Object Storage no necesita «borrar»: se marca cerrada."""
        if not token or len(token) > 200:
            return
        clave = PREFIJO_SESIONES + _hash_token(token) + ".json"
        if (datos := self.almacen.leer(clave)) is not None:
            self.almacen.guardar(clave, json.dumps({**json.loads(datos), "cerrada": True}).encode(), "application/json")
