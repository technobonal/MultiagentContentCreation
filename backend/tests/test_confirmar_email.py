"""Confirmar el email al registrarse con contraseña: un código de 6 números, con el SMTP de mentira."""
import re

import pytest
from fastapi.testclient import TestClient

from app import config
from app.almacen import crear_almacen
from app.api.sesion import obtener_cuentas
from app.cuentas import CONFIRMAR_DURACION_SEG, CONFIRMAR_INTENTOS, RECUPERAR_MAX_DIA, CuentaError, Cuentas
from app.main import app
from tests.test_correo import Smtp, casilla  # noqa: F401 (la fixture se aplica sola)

CLAVE = "una clave larga"


@pytest.fixture(autouse=True)
def abierto(monkeypatch):
    monkeypatch.setattr(config, "REGISTRO_ABIERTO", True)


def _registrar(email="ana@ejemplo.com", **extra):
    c = TestClient(app)
    r = c.post("/api/sesion/registro", json={"email": email, "nombre": "Gane en http://malo.ejemplo", "clave": CLAVE, **extra})
    assert r.status_code == 201
    return c, r.json()["usuario"]


def _codigo(mensaje):
    return re.search(r"^(\d{6})$", mensaje.get_body(("plain",)).get_content(), re.M)[1]


def test_de_punta_a_punta(casilla):  # noqa: F811
    c, usuario = _registrar()
    assert usuario["sin_confirmar"] is True and [m["To"] for m in casilla] == ["ana@ejemplo.com"]
    codigo = _codigo(casilla[0])
    assert codigo in casilla[0]["Subject"] and "malo.ejemplo" not in casilla[0].as_string()  # el nombre no viaja

    for ruta in ("/api/fuentes", "/api/runs", "/api/cuenta"):  # hasta confirmar, nada
        assert c.get(ruta).status_code == 403
    assert c.post("/api/runs", json={}).status_code == 403
    assert c.get("/api/sesion").json()["usuario"]["sin_confirmar"] is True

    malo = c.post("/api/sesion/confirmar", json={"codigo": "x"})
    assert malo.status_code == 422 and "correcto" in malo.json()["detail"]
    bien = c.post("/api/sesion/confirmar", json={"codigo": f" {codigo[:3]} {codigo[3:]} "})  # pegado con espacios
    assert bien.status_code == 200 and "sin_confirmar" not in bien.json()["usuario"]
    assert c.get("/api/cuenta").json()["usuario"]["verificado"] is True
    assert c.post("/api/sesion/confirmar/reenviar").status_code == 409


def test_el_codigo_solo_vale_con_la_sesion_de_esa_cuenta(casilla):  # noqa: F811
    _registrar()
    codigo = _codigo(casilla[0])
    assert TestClient(app).post("/api/sesion/confirmar", json={"codigo": codigo}).status_code == 401
    otro, _ = _registrar("otro@ejemplo.com")
    if _codigo(casilla[1]) != codigo:
        assert otro.post("/api/sesion/confirmar", json={"codigo": codigo}).status_code == 422
    assert obtener_cuentas().invitado("ana@ejemplo.com").verificado is False


def test_volver_a_entrar_no_manda_otro_y_reenviar_si(casilla, monkeypatch):  # noqa: F811
    _registrar()
    c = TestClient(app)
    assert c.post("/api/sesion", json={"email": "ana@ejemplo.com", "clave": CLAVE}).json()["usuario"]["sin_confirmar"]
    assert len(casilla) == 1  # el primero sigue sirviendo
    assert c.post("/api/sesion/confirmar/reenviar").status_code == 429  # enseguida, no
    monkeypatch.setattr("app.cuentas.RECUPERAR_PAUSA_SEG", 0)
    assert c.post("/api/sesion/confirmar/reenviar").status_code == 202 and len(casilla) == 2
    Smtp.falla = OSError()
    assert c.post("/api/sesion/confirmar/reenviar").status_code == 503


def test_intentos_vencimiento_y_tope_del_dia():
    reloj = [1_000_000.0]
    cuentas = Cuentas(crear_almacen(), lambda: reloj[0])
    ana = cuentas.crear_usuario("ana@ejemplo.com", "Ana", CLAVE, False)
    primero = cuentas.pedir_confirmacion(ana.id)
    for _ in range(CONFIRMAR_INTENTOS):
        with pytest.raises(CuentaError):
            cuentas.confirmar_email(ana.id, "no")
    with pytest.raises(CuentaError, match="Demasiados"):
        cuentas.confirmar_email(ana.id, primero)  # ni el correcto, tras 5 fallos
    reloj[0] += 61
    segundo = cuentas.pedir_confirmacion(ana.id, solo_si_falta=True)
    reloj[0] += CONFIRMAR_DURACION_SEG
    with pytest.raises(CuentaError, match="venció"):
        cuentas.confirmar_email(ana.id, segundo)
    for _ in range(RECUPERAR_MAX_DIA - 2):
        reloj[0] += 61
        ultimo = cuentas.pedir_confirmacion(ana.id)
    reloj[0] += 61
    with pytest.raises(CuentaError, match="mañana"):
        cuentas.pedir_confirmacion(ana.id)
    assert cuentas.confirmar_email(ana.id, ultimo).verificado


def test_quien_no_hace_falta_que_confirme(casilla, monkeypatch):  # noqa: F811
    cuentas = obtener_cuentas()
    cuentas.crear_usuario("invitada@ejemplo.com", "Inés", CLAVE)
    c = TestClient(app)
    assert "sin_confirmar" not in c.post("/api/sesion", json={"email": "invitada@ejemplo.com", "clave": CLAVE}).json()["usuario"]
    monkeypatch.setattr(config, "SMTP_CLAVE", "")  # sin correo configurado nadie queda trabado
    c, usuario = _registrar()
    assert "sin_confirmar" not in usuario and c.get("/api/cuenta").status_code == 200 and casilla == []


def test_en_portugues_y_google_tambien_confirma(casilla):  # noqa: F811
    _registrar(idioma="pt-BR")
    assert "é o seu código" in casilla[0]["Subject"] and 'lang="pt-BR"' in casilla[0].get_body(("html",)).get_content()
    assert obtener_cuentas().entrar_con_google("ana@ejemplo.com", "Ana", True).verificado
