"""SD1b · Sesión: CUENTAS=1 protege /api, entrar con contraseña o con Google (falso, sin red) y salir."""
import base64
import json
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient

from app import config
from app.almacen.local import AlmacenLocal
from app.cuentas import Cuentas, google
from app.main import app

SECRETO = "secreto-de-prueba"


@pytest.fixture
def con_cuentas(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "REGISTRO_ABIERTO", False)  # solo invitados; el registro abierto: test_registro.py
    monkeypatch.setattr(config, "GOOGLE_CLIENT_ID", "cliente.apps.googleusercontent.com")
    monkeypatch.setattr(config, "GOOGLE_CLIENT_SECRET", "x")
    monkeypatch.setattr(config, "SESSION_SECRET_KEY", SECRETO)
    cuentas = Cuentas(AlmacenLocal(config.ALMACEN_DIR))
    cuentas.crear_usuario("ana@ejemplo.com", "Ana", "clave de prueba 1")
    cuentas.crear_usuario("beto@ejemplo.com", "Beto")  # solo Google
    yield TestClient(app)
    app.state.http_google = None


def _id_token(**reclamos):
    base = {"aud": "cliente.apps.googleusercontent.com", "iss": "https://accounts.google.com", "email_verified": True}
    cuerpo = base64.urlsafe_b64encode(json.dumps({**base, **reclamos}).encode()).decode().rstrip("=")
    return f"cabecera.{cuerpo}.firma"


class GoogleFalso:
    def __init__(self, id_token, estado=200):
        self.id_token, self.estado, self.pedidos = id_token, estado, []

    async def post(self, url, data):
        self.pedidos.append(data)
        id_token = self.id_token

        class R:
            status_code = self.estado

            def json(self):
                return {"id_token": id_token}

        return R()


def test_sin_cuentas_todo_sigue_abierto_como_usuario_local():
    r = TestClient(app).get("/api/sesion")
    assert r.status_code == 200 and r.json()["usuario"]["id"] == "local" and r.json()["cuentas"] is False
    assert TestClient(app).get("/api/fuentes").status_code == 200


def test_con_cuentas_api_pide_sesion_y_la_contrasena_la_abre_y_salir_la_cierra(con_cuentas):
    cliente = con_cuentas
    assert cliente.get("/api/fuentes").status_code == 401
    assert cliente.get("/api/sesion").json()["usuario"] is None  # sin sesión: 200 con las opciones del ingreso
    assert cliente.post("/api/sesion", json={"email": "ana@ejemplo.com", "clave": "mala clave 123"}).status_code == 401
    assert cliente.post("/api/sesion", json={"email": "beto@ejemplo.com", "clave": ""}).status_code == 401  # sin clave
    assert cliente.post("/api/sesion", json={"email": 1}).status_code == 422
    r = cliente.post("/api/sesion", json={"email": "ANA@ejemplo.com", "clave": "clave de prueba 1"})
    assert r.status_code == 200 and r.json()["usuario"]["email"] == "ana@ejemplo.com"
    assert "httponly" in r.headers["set-cookie"].lower()
    assert cliente.get("/api/fuentes").status_code == 200
    assert cliente.get("/api/sesion").json()["usuario"]["nombre"] == "Ana"
    token = cliente.cookies.get(config.SESION_COOKIE)
    assert cliente.delete("/api/sesion").status_code == 200
    cliente.cookies.set(config.SESION_COOKIE, token)  # aunque guarde la cookie vieja, la sesión ya no vale
    assert cliente.get("/api/fuentes").status_code == 401


def _iniciar_google(cliente):
    r = cliente.get("/api/sesion/google", follow_redirects=False)
    assert r.status_code == 302
    url = urlparse(r.headers["location"])
    q = parse_qs(url.query)
    assert url.netloc == "accounts.google.com" and q["code_challenge_method"] == ["S256"]
    assert q["redirect_uri"] == ["http://testserver/api/sesion/google/callback"]
    return q["state"][0]


def test_google_abre_sesion_solo_a_un_invitado(con_cuentas):
    cliente = con_cuentas
    state = _iniciar_google(cliente)
    app.state.http_google = falso = GoogleFalso(_id_token(email="Beto@ejemplo.com", name="Beto"))
    r = cliente.get(f"/api/sesion/google/callback?code=abc&state={state}", follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"] == "/"
    assert falso.pedidos[0]["code_verifier"] and falso.pedidos[0]["code"] == "abc"
    assert cliente.get("/api/sesion").json()["usuario"]["email"] == "beto@ejemplo.com"
    # Un email que no está invitado no entra.
    cliente.cookies.clear()
    state = _iniciar_google(cliente)
    app.state.http_google = GoogleFalso(_id_token(email="intruso@ejemplo.com"))
    r = cliente.get(f"/api/sesion/google/callback?code=abc&state={state}", follow_redirects=False)
    assert r.headers["location"] == "/?ingreso=no_habilitado"
    assert cliente.get("/api/fuentes").status_code == 401


@pytest.mark.parametrize("token, state_ok", [
    (_id_token(email="beto@ejemplo.com", email_verified=False), True),   # Google no verificó el email
    (_id_token(email="beto@ejemplo.com", aud="otra-app"), True),         # id_token de otra aplicación
    (_id_token(email="beto@ejemplo.com"), False),                         # state que no coincide (CSRF)
])
def test_google_rechaza_email_sin_verificar_otra_app_o_state_ajeno(con_cuentas, token, state_ok):
    cliente = con_cuentas
    state = _iniciar_google(cliente)
    app.state.http_google = GoogleFalso(token)
    r = cliente.get(f"/api/sesion/google/callback?code=abc&state={state if state_ok else 'otro'}", follow_redirects=False)
    assert r.headers["location"] == "/?ingreso=fallo"
    assert cliente.get("/api/fuentes").status_code == 401


def test_estado_firmado_vence_y_no_se_puede_falsificar():
    state, verificador, cookie = google.nuevo_estado(SECRETO, ahora=1000)
    assert google.leer_estado(SECRETO, cookie, state, ahora=1100) == verificador
    with pytest.raises(google.GoogleError):
        google.leer_estado(SECRETO, cookie, state, ahora=1000 + google.ESTADO_DURACION_SEG + 1)
    with pytest.raises(google.GoogleError):
        google.leer_estado("otro secreto", cookie, state, ahora=1100)
    with pytest.raises(google.GoogleError):
        google.leer_estado(SECRETO, "basura", state, ahora=1100)
