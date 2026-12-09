"""SD1d · Registro abierto: crear cuenta con email y contraseña, o entrando con Google, sin tomar cuentas ajenas."""
import pytest
from fastapi.testclient import TestClient

from app import config
from app.api.sesion import obtener_cuentas
from app.main import app
from tests.test_sesion import SECRETO, GoogleFalso, _id_token, _iniciar_google


@pytest.fixture
def abierto(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "REGISTRO_ABIERTO", True)
    monkeypatch.setattr(config, "GOOGLE_CLIENT_ID", "cliente.apps.googleusercontent.com")
    monkeypatch.setattr(config, "GOOGLE_CLIENT_SECRET", "x")
    monkeypatch.setattr(config, "SESSION_SECRET_KEY", SECRETO)
    yield TestClient(app)
    app.state.http_google = None


def _entrar_google(cliente, email):
    state = _iniciar_google(cliente)
    app.state.http_google = GoogleFalso(_id_token(email=email, name="Caro"))
    return cliente.get(f"/api/sesion/google/callback?code=abc&state={state}", follow_redirects=False)


def test_crear_cuenta_abre_sesion_y_no_repite_email(abierto):
    cliente = abierto
    sesion = cliente.get("/api/sesion").json()
    assert sesion["usuario"] is None and sesion["registro"] is True and sesion["google"] is True
    r = cliente.post("/api/sesion/registro", json={"email": "Caro@Ejemplo.com", "nombre": "Caro", "clave": "clave larga 123"})
    assert r.status_code == 201 and r.json()["usuario"]["email"] == "caro@ejemplo.com"
    assert cliente.get("/api/fuentes").status_code == 200
    otro = TestClient(app)
    assert otro.post("/api/sesion/registro", json={"email": "caro@ejemplo.com", "clave": "otra clave 456"}).status_code == 409
    assert otro.post("/api/sesion/registro", json={"email": "dani@ejemplo.com", "clave": "corta"}).status_code == 422
    assert otro.post("/api/sesion/registro", json={"email": "dani@ejemplo.com"}).status_code == 422
    assert otro.post("/api/sesion", json={"email": "caro@ejemplo.com", "clave": "clave larga 123"}).status_code == 200


def test_registro_cerrado_responde_403(abierto, monkeypatch):
    monkeypatch.setattr(config, "REGISTRO_ABIERTO", False)
    r = abierto.post("/api/sesion/registro", json={"email": "eva@ejemplo.com", "clave": "clave larga 123"})
    assert r.status_code == 403
    assert abierto.get("/api/sesion").json()["registro"] is False


def test_google_crea_la_cuenta_si_el_registro_esta_abierto(abierto):
    r = _entrar_google(abierto, "nueva@ejemplo.com")
    assert r.headers["location"] == "/"
    assert abierto.get("/api/sesion").json()["usuario"]["email"] == "nueva@ejemplo.com"


def test_google_le_quita_la_clave_a_quien_registro_un_email_ajeno(abierto):
    """Alguien crea una cuenta con el email de otra persona: cuando la dueña real entra con Google, la clave del
    intruso deja de servir (la cuenta pasa a verificada y sin contraseña)."""
    intruso = TestClient(app)
    assert intruso.post("/api/sesion/registro", json={"email": "duena@ejemplo.com", "clave": "clave del intruso"}).status_code == 201
    assert _entrar_google(abierto, "duena@ejemplo.com").headers["location"] == "/"
    usuario = obtener_cuentas().invitado("duena@ejemplo.com")
    assert usuario.verificado and usuario.hash_clave == ""
    assert TestClient(app).post("/api/sesion", json={"email": "duena@ejemplo.com", "clave": "clave del intruso"}).status_code == 401
