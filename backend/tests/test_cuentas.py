"""SD1a · Cuentas: contraseñas con scrypt, usuarios por invitación y sesiones en el almacén (sin red ni esperas)."""
import json

import pytest

from app.almacen.local import AlmacenLocal
from app.cuentas import PREFIJO_SESIONES, SESION_DURACION_SEG, CuentaError, Cuentas, claves


class Reloj:
    def __init__(self):
        self.ahora = 1_000_000.0

    def __call__(self):
        return self.ahora


@pytest.fixture
def cuentas(tmp_path):
    return Cuentas(AlmacenLocal(tmp_path), reloj := Reloj()), reloj, tmp_path


def test_el_hash_verifica_la_clave_correcta_y_nunca_guarda_la_clave():
    h = claves.hashear("una clave larga")
    assert h.startswith("scrypt$") and "una clave larga" not in h
    assert claves.verificar("una clave larga", h)
    assert not claves.verificar("otra clave larga", h)
    assert claves.hashear("una clave larga") != h  # sal distinta cada vez
    assert not claves.verificar("x", "basura") and not claves.verificar("x", "md5$1$1$1$a$b")
    with pytest.raises(ValueError):
        claves.hashear("corta")


def test_crear_usuario_y_autenticar(cuentas):
    c, _, carpeta = cuentas
    u = c.crear_usuario("  Ana@Ejemplo.com ", "Ana", "clave de prueba 1")
    assert u.email == "ana@ejemplo.com" and u.id.startswith("u_")
    assert "hash_clave" not in u.publico()
    assert c.autenticar("ANA@ejemplo.com", "clave de prueba 1") == u
    assert c.autenticar("ana@ejemplo.com", "otra clave larga") is None
    assert c.autenticar("nadie@ejemplo.com", "clave de prueba 1") is None
    assert c.autenticar("no es un email", "clave de prueba 1") is None
    # En el almacén no queda la contraseña.
    assert "clave de prueba 1" not in (carpeta / "cuentas" / "usuarios.json").read_text(encoding="utf-8")


def test_no_se_repite_el_email_ni_se_acepta_un_dato_invalido(cuentas):
    c, _, _ = cuentas
    c.crear_usuario("ana@ejemplo.com", "Ana", "clave de prueba 1")
    with pytest.raises(CuentaError):
        c.crear_usuario("ANA@ejemplo.com", "Otra", "clave de prueba 2")
    with pytest.raises(CuentaError):
        c.crear_usuario("sin-arroba", "X", "clave de prueba 3")
    with pytest.raises(CuentaError):
        c.crear_usuario("b@ejemplo.com", "B", "corta")


def test_sesion_abre_vence_y_se_cierra(cuentas):
    c, reloj, carpeta = cuentas
    u = c.crear_usuario("ana@ejemplo.com", "Ana", "clave de prueba 1")
    token = c.abrir_sesion(u)
    assert c.usuario_de_sesion(token) == u
    # En el almacén solo está el hash del token.
    guardadas = list((carpeta / PREFIJO_SESIONES).glob("*.json"))
    assert len(guardadas) == 1 and token not in guardadas[0].name
    assert json.loads(guardadas[0].read_text())["usuario"] == u.id
    assert c.usuario_de_sesion("token-inventado") is None and c.usuario_de_sesion(None) is None
    # Vence.
    reloj.ahora += SESION_DURACION_SEG + 1
    assert c.usuario_de_sesion(token) is None
    # Cerrar una vigente.
    reloj.ahora -= SESION_DURACION_SEG
    otro = c.abrir_sesion(u)
    c.cerrar_sesion(otro)
    assert c.usuario_de_sesion(otro) is None
    c.cerrar_sesion("no-existe")  # no lanza


def test_quitar_un_invitado_le_cierra_la_puerta(cuentas):
    c, _, _ = cuentas
    u = c.crear_usuario("ana@ejemplo.com", "Ana")
    token = c.abrir_sesion(u)
    assert c.quitar_usuario("ANA@ejemplo.com") == u
    assert c.invitado("ana@ejemplo.com") is None and c.usuario_de_sesion(token) is None
    with pytest.raises(CuentaError):
        c.quitar_usuario("ana@ejemplo.com")


def test_registros_simultaneos_no_se_pisan(tmp_path):
    """Muchos hilos creando cuentas a la vez: todas quedan guardadas (el candado serializa leer → guardar)."""
    from concurrent.futures import ThreadPoolExecutor

    from app.almacen.local import AlmacenLocal
    from app.cuentas import Cuentas

    cuentas = Cuentas(AlmacenLocal(tmp_path))
    with ThreadPoolExecutor(max_workers=8) as hilos:
        list(hilos.map(lambda i: cuentas.crear_usuario(f"persona{i}@ejemplo.com", f"P{i}"), range(24)))
    assert len({u.email for u in cuentas._usuarios()}) == 24
