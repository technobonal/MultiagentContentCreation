"""SD1 · Cuentas: usuarios (creados por invitación) y sesiones, guardados en el almacén.

Pensado como Object Storage (igual que los runs): `cuentas/usuarios.json` es un objeto chico con todos los usuarios
(un piloto de pocas cuentas, creadas a mano con `python -m app.cuentas.crear_usuario`), y cada sesión es su propio
objeto `cuentas/sesiones/<sha256 del token>.json`. El token solo viaja en la cookie: en el almacén queda su hash, así
que leer el almacén no alcanza para entrar como otro.
"""
from __future__ import annotations

import functools
import hashlib
import hmac
import json
import re
import secrets
import threading
import time
from collections.abc import Callable
from dataclasses import asdict, dataclass, field, replace
from pathlib import Path

from app.almacen import Almacen
from app.cuentas import claves

CLAVE_USUARIOS = "cuentas/usuarios.json"
PREFIJO_SESIONES = "cuentas/sesiones/"
SESION_DURACION_SEG = 14 * 24 * 3600  # dos semanas: un piloto no debería tener que entrar todos los días
_EMAIL = re.compile(r"[^@\s]+@[^@\s]+\.[^@\s]+")
IDIOMAS = ("es", "pt-BR")
NOMBRE_MAX = 80
_PAIS = re.compile(r"[A-Z]{2}")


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
    # SD1e · Perfil: idioma de la interfaz y país (ISO 3166-1 alfa-2; lo pedirán los impuestos al cobrar).
    idioma: str = "es"
    pais: str = ""
    # SD1e · Cobro (campo abierto): el plan y el id de cliente en el procesador de pagos (Stripe o MercadoPago).
    # La tarjeta y los datos fiscales nunca se guardan aquí: los guarda el procesador.
    plan: str = "beta"
    cliente_cobro: str = ""
    # E4 · Su marca (`marca.validar_marca`); {} mientras no la guarde.
    marca: dict = field(default_factory=dict, hash=False)

    def publico(self) -> dict:
        """Lo que se puede mostrar o devolver por la API (nunca el hash ni el id de cobro)."""
        ficha = {"id": self.id, "email": self.email, "nombre": self.nombre}
        if falta_confirmar(self):
            ficha["sin_confirmar"] = True  # la pantalla pide el código del email antes de abrir la app
        return {**ficha, "admin": True} if es_admin(self) else ficha

    def perfil(self) -> dict:
        """La ficha completa para «Mi cuenta» (su dueño): `publico` más perfil, ingreso y plan."""
        return {**self.publico(), "idioma": self.idioma, "pais": self.pais, "verificado": self.verificado,
                "tiene_clave": bool(self.hash_clave), "creado": self.creado, "plan": self.plan,
                "marca": self.marca}


PREFIJO_RECUPERAR = "cuentas/recuperar/"
RECUPERAR_DURACION_SEG = 30 * 60
RECUPERAR_PAUSA_SEG = 60
RECUPERAR_MAX_DIA = 5
# Confirmar el email al registrarse: un código de 6 números que se escribe en la misma pantalla.
PREFIJO_CONFIRMAR = "cuentas/confirmar/"
CONFIRMAR_DURACION_SEG = 30 * 60
CONFIRMAR_INTENTOS = 5  # por código; con 5 códigos por día, adivinarlo es 25 en un millón

DUENO_LOCAL = "local"  # dueño de lo creado con CUENTAS=0 y de los datos anteriores a SD1


def falta_confirmar(usuario: Usuario) -> bool:
    """¿Tiene que confirmar su email antes de usar la app? Solo si podemos mandarle el código: sin correo configurado
    nadie queda trabado."""
    from app import config, correo

    return config.CUENTAS and not usuario.verificado and correo.configurado()


def es_admin(usuario: Usuario) -> bool:
    """¿Administra la plataforma? Exige el email verificado: con el registro abierto, cualquiera puede escribir el
    email de otra persona al crear una cuenta."""
    from app import config

    return config.CUENTAS and usuario.verificado and usuario.email in config.ADMIN_EMAILS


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
    (sus fuentes de antes siguen ahí); para los demás, `usuarios/<id>/` adentro: nadie ve los archivos de otro.
    Con `ALMACEN=oci` es la copia temporal de lo que está en la nube y usa la red: desde la API, en un hilo."""
    return _carpeta_de_dueno(DUENO_LOCAL if puede_ver(DUENO_LOCAL, usuario) else usuario.id)


def _carpeta_de_dueno(dueno_id: str) -> Path:
    from app import config
    from app.fuentes import nube

    if nube.en_la_nube():
        return nube.carpeta_de(dueno_id)
    return config.FUENTES_DIR if dueno_id == DUENO_LOCAL else config.FUENTES_DIR / "usuarios" / dueno_id


def carpeta_fuentes_de(dueno_id: str) -> Path:
    """`carpeta_fuentes` a partir del id del dueño de un run (lo que tiene el orquestador)."""
    from app import config
    from app.almacen import crear_almacen

    if not config.CUENTAS:
        return _carpeta_de_dueno(DUENO_LOCAL)
    usuario = Cuentas(crear_almacen()).buscar(dueno_id)
    return carpeta_fuentes(usuario) if usuario else _carpeta_de_dueno(dueno_id)


def _normalizar_email(email: str) -> str:
    email = (email or "").strip().casefold()
    if not _EMAIL.fullmatch(email):
        raise CuentaError("El email no es válido.")
    return email


def _pedidos_del_dia(dato: dict, ahora: float) -> list[float]:
    """Cuándo se le mandaron emails de este tipo en las últimas 24 h (el tope protege la casilla de las personas)."""
    return [t for t in dato.get("pedidos", []) if t > ahora - 24 * 3600]


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


# Un solo candado para todo cambio de `usuarios.json` (leer → cambiar → guardar): sin él, dos registros al mismo
# tiempo (cada pedido corre en su hilo) leen la misma lista y el segundo en guardar borra al primero. Reentrante
# porque `entrar_con_google` crea la cuenta dentro de su propio cambio. Vale dentro de un proceso: con varias
# réplicas las cuentas pasan a Postgres (SD4).
_CANDADO_USUARIOS = threading.RLock()


def _con_candado(metodo):
    @functools.wraps(metodo)
    def envuelto(*args, **kwargs):
        with _CANDADO_USUARIOS:
            return metodo(*args, **kwargs)
    return envuelto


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

    @_con_candado
    def crear_usuario(self, email: str, nombre: str, clave: str | None = None, verificado: bool = True,
                      idioma: str = "es") -> Usuario:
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
                        self.reloj(), verificado, idioma if idioma in IDIOMAS else "es")
        self._guardar([*usuarios, nuevo])
        return nuevo

    @_con_candado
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

    @_con_candado
    def _reemplazar(self, usuario_id: str, cambiar: Callable[[Usuario], Usuario]) -> Usuario:
        usuarios = self._usuarios()
        actual = next((u for u in usuarios if u.id == usuario_id), None)
        if actual is None:
            raise CuentaError("La cuenta no existe.")
        nuevo = cambiar(actual)
        self._guardar([nuevo if u is actual else u for u in usuarios])
        return nuevo

    def actualizar_perfil(self, usuario_id: str, nombre: str | None = None, idioma: str | None = None,
                          pais: str | None = None) -> Usuario:
        """SD1e · Cambia lo que venga (None = no tocar). El email no se cambia aquí: es la llave de Google."""
        cambios: dict = {}
        if nombre is not None:
            nombre = " ".join(nombre.split())
            if not nombre or len(nombre) > NOMBRE_MAX:
                raise CuentaError(f"El nombre debe tener entre 1 y {NOMBRE_MAX} caracteres.")
            cambios["nombre"] = nombre
        if idioma is not None:
            if idioma not in IDIOMAS:
                raise CuentaError(f"Idioma no disponible (opciones: {', '.join(IDIOMAS)}).")
            cambios["idioma"] = idioma
        if pais is not None:
            pais = pais.strip().upper()
            if pais and not _PAIS.fullmatch(pais):
                raise CuentaError("El país va como código de dos letras (AR, BR, UY…).")
            cambios["pais"] = pais
        return self._reemplazar(usuario_id, lambda u: replace(u, **cambios))

    def guardar_marca(self, usuario_id: str, marca: dict) -> Usuario:
        """E4 · Reemplaza su marca (ya validada por `marca.validar_marca`); el logo se sube aparte y se conserva."""
        return self._reemplazar(usuario_id, lambda u: replace(
            u, marca={**marca, **({"logo": u.marca["logo"]} if u.marca.get("logo") else {})}))

    def marcar_logo(self, usuario_id: str, huella: str | None) -> Usuario:
        """E4-2 · Anota la huella del logo guardado, o la quita con None."""
        def cambiar(u: Usuario) -> Usuario:
            if not u.marca:
                raise CuentaError("Primero guarda tu marca y después sube el logo.")
            sin = {c: v for c, v in u.marca.items() if c != "logo"}
            return replace(u, marca={**sin, "logo": huella} if huella else sin)
        return self._reemplazar(usuario_id, cambiar)

    def cambiar_clave(self, usuario_id: str, actual: str, nueva: str) -> Usuario:
        """SD1e · Con contraseña, pide la actual. Sin contraseña (entró solo con Google), la crea sin pedir nada:
        la sesión abierta con Google ya prueba quién es."""
        def cambiar(u: Usuario) -> Usuario:
            if u.hash_clave and not claves.verificar(actual or "", u.hash_clave):
                raise CuentaError("La contraseña actual no coincide.")
            try:
                return replace(u, hash_clave=claves.hashear(nueva))
            except ValueError as exc:
                raise CuentaError(str(exc)) from exc
        return self._reemplazar(usuario_id, cambiar)

    @_con_candado
    def eliminar(self, usuario_id: str) -> Usuario:
        """SD1e · Borra la cuenta y cierra todas sus sesiones. Lo que creó lo borra antes la ruta
        (`borrado.borrar_rastro`)."""
        usuarios = self._usuarios()
        quitado = next((u for u in usuarios if u.id == usuario_id), None)
        if quitado is None:
            raise CuentaError("La cuenta no existe.")
        self._guardar([u for u in usuarios if u is not quitado])
        self.cerrar_otras_sesiones(usuario_id, None)
        return quitado

    def todos(self) -> list[Usuario]:
        return self._usuarios()

    def buscar(self, usuario_id: str) -> Usuario | None:
        return next((u for u in self._usuarios() if u.id == usuario_id), None)

    @_con_candado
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

    # ---- recuperar la contraseña (SD4) ----

    @_con_candado
    def pedir_recuperacion(self, email: str) -> tuple[Usuario, str] | None:
        """El usuario y un código de un solo uso para poner una contraseña nueva; None si no hay cuenta o si pidió
        demasiados (así nadie puede llenarle la casilla a otro). Pedir uno nuevo anula el anterior."""
        usuario = self.invitado(email)
        if usuario is None:
            return None
        clave, ahora = f"{PREFIJO_RECUPERAR}{usuario.id}.json", self.reloj()
        previo = json.loads(self.almacen.leer(clave) or b"{}")
        pedidos = _pedidos_del_dia(previo, ahora)
        if len(pedidos) >= RECUPERAR_MAX_DIA or (pedidos and ahora - pedidos[-1] < RECUPERAR_PAUSA_SEG):
            return None
        secreto = secrets.token_urlsafe(32)
        dato = {"hash": _hash_token(secreto), "vence": ahora + RECUPERAR_DURACION_SEG, "pedidos": [*pedidos, ahora]}
        self.almacen.guardar(clave, json.dumps(dato).encode(), "application/json")
        return usuario, f"{usuario.id}.{secreto}"

    @_con_candado
    def recuperar(self, codigo: str, nueva: str) -> Usuario:
        """Pone la contraseña nueva y cierra todas las sesiones (si alguien había entrado, queda afuera). El código
        llegó a su casilla: eso también prueba que el email es suyo. CuentaError si no vale o la contraseña es corta
        (en ese caso el código sigue sirviendo)."""
        usuario_id, _, secreto = (codigo or "").partition(".")
        invalido = CuentaError("El enlace no es válido o ya venció. Pide uno nuevo.")
        if not re.fullmatch(r"u_[0-9a-f]{1,32}", usuario_id) or not 0 < len(secreto) <= 200:
            raise invalido
        clave = f"{PREFIJO_RECUPERAR}{usuario_id}.json"
        dato = json.loads(self.almacen.leer(clave) or b"{}")
        if dato.get("vence", 0) <= self.reloj() or not hmac.compare_digest(dato.get("hash", ""), _hash_token(secreto)):
            raise invalido
        try:
            hash_clave = claves.hashear(nueva)
        except ValueError as exc:
            raise CuentaError(str(exc)) from exc
        # El código se gasta antes de cambiar nada; quedan los pedidos, para el tope del día.
        self.almacen.guardar(clave, json.dumps({"pedidos": dato.get("pedidos", [])}).encode(), "application/json")
        usuario = self._reemplazar(usuario_id, lambda u: replace(u, hash_clave=hash_clave, verificado=True))
        self.cerrar_otras_sesiones(usuario_id, None)
        return usuario

    # ---- confirmar el email ----

    @_con_candado
    def pedir_confirmacion(self, usuario_id: str, solo_si_falta: bool = False) -> str | None:
        """Un código nuevo de 6 números (anula el anterior). CuentaError si pidió demasiados. Con `solo_si_falta`, None
        cuando ya tiene uno que sirve (al volver a entrar no hace falta otro email)."""
        clave, ahora = f"{PREFIJO_CONFIRMAR}{usuario_id}.json", self.reloj()
        previo = json.loads(self.almacen.leer(clave) or b"{}")
        if solo_si_falta and previo.get("vence", 0) > ahora and previo.get("intentos", 0) < CONFIRMAR_INTENTOS:
            return None
        pedidos = _pedidos_del_dia(previo, ahora)
        if pedidos and ahora - pedidos[-1] < RECUPERAR_PAUSA_SEG:
            raise CuentaError("Te mandamos un código hace instantes. Espera un minuto antes de pedir otro.")
        if len(pedidos) >= RECUPERAR_MAX_DIA:
            raise CuentaError("Ya te mandamos varios códigos hoy. Prueba de nuevo mañana o entra con Google.")
        codigo = f"{secrets.randbelow(10**6):06d}"
        dato = {"hash": _hash_token(f"{usuario_id}.{codigo}"), "vence": ahora + CONFIRMAR_DURACION_SEG, "intentos": 0,
                "pedidos": [*pedidos, ahora]}
        self.almacen.guardar(clave, json.dumps(dato).encode(), "application/json")
        return codigo

    @_con_candado
    def confirmar_email(self, usuario_id: str, codigo: str) -> Usuario:
        """Marca el email como verificado si el código es el que se mandó. Quien llama ya comprobó la sesión: el código
        solo no alcanza, así nadie confirma por error la cuenta que otro abrió con su email."""
        usuario = self.buscar(usuario_id)
        if usuario is not None and usuario.verificado:
            return usuario
        clave = f"{PREFIJO_CONFIRMAR}{usuario_id}.json"
        dato = json.loads(self.almacen.leer(clave) or b"{}")
        if dato.get("vence", 0) <= self.reloj():
            raise CuentaError("El código venció. Pide uno nuevo.")
        quedan = CONFIRMAR_INTENTOS - dato.get("intentos", 0)
        if quedan <= 0:
            raise CuentaError("Demasiados intentos con este código. Pide uno nuevo.")
        limpio = "".join(codigo.split())
        if not hmac.compare_digest(dato["hash"], _hash_token(f"{usuario_id}.{limpio}")):
            self.almacen.guardar(clave, json.dumps({**dato, "intentos": dato["intentos"] + 1}).encode(), "application/json")
            raise CuentaError("Ese código no es correcto. Revísalo y prueba de nuevo." if quedan > 1 else
                              "Demasiados intentos con este código. Pide uno nuevo.")
        confirmado = self._reemplazar(usuario_id, lambda u: replace(u, verificado=True))
        self.almacen.borrar(clave)
        return confirmado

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

    def cerrar_otras_sesiones(self, usuario_id: str, token_actual: str | None) -> int:
        """SD1e · Cierra todas las sesiones del usuario menos la de `token_actual` (None: todas). Cuántas cerró."""
        propia = PREFIJO_SESIONES + _hash_token(token_actual) + ".json" if token_actual else None
        cerradas = 0
        for clave in self.almacen.listar(PREFIJO_SESIONES):
            if clave == propia or (datos := self.almacen.leer(clave)) is None:
                continue
            dato = json.loads(datos)
            if dato.get("usuario") == usuario_id and not dato.get("cerrada"):
                self.almacen.guardar(clave, json.dumps({**dato, "cerrada": True}).encode(), "application/json")
                cerradas += 1
        return cerradas

    def cerrar_sesion(self, token: str | None) -> None:
        """La sesión deja de valer. Object Storage no necesita «borrar»: se marca cerrada."""
        if not token or len(token) > 200:
            return
        clave = PREFIJO_SESIONES + _hash_token(token) + ".json"
        if (datos := self.almacen.leer(clave)) is not None:
            self.almacen.guardar(clave, json.dumps({**json.loads(datos), "cerrada": True}).encode(), "application/json")
