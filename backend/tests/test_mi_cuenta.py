"""SD1e-1 · «Mi cuenta»: perfil, contraseña, otras sesiones, exportar y eliminar."""
import pytest
from fastapi.testclient import TestClient

from app import config
from app.api.sesion import obtener_cuentas
from app.main import app

CLAVE = "clave de prueba 1"


@pytest.fixture
def ana(monkeypatch, tmp_path):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "REGISTRO_ABIERTO", True)
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path / "fuentes")
    cliente = TestClient(app)
    assert cliente.post("/api/sesion/registro", json={"email": "ana@ejemplo.com", "nombre": "Ana", "clave": CLAVE}).status_code == 201
    return cliente


def _entrar(email="ana@ejemplo.com", clave=CLAVE):
    cliente = TestClient(app)
    assert cliente.post("/api/sesion", json={"email": email, "clave": clave}).status_code == 200
    return cliente


def test_ficha_y_editar_perfil(ana):
    ficha = ana.get("/api/cuenta").json()
    assert ficha["usuario"]["nombre"] == "Ana" and ficha["usuario"]["tiene_clave"] is True
    assert ficha["usuario"]["idioma"] == "es" and ficha["cobro"]["plan"] == "beta"
    assert ficha["cobro"]["uso"] == {"usados": 0, "cupo": config.CUPO_DIARIO, "libera": None}
    assert "hash_clave" not in ficha["usuario"] and "cliente_cobro" not in ficha["usuario"]
    r = ana.patch("/api/cuenta", json={"nombre": "  Ana   Paz ", "idioma": "pt-BR", "pais": "br"})
    u = r.json()["usuario"]
    assert r.status_code == 200 and (u["nombre"], u["idioma"], u["pais"]) == ("Ana Paz", "pt-BR", "BR")
    for malo in ({"idioma": "fr"}, {"pais": "Brasil"}, {"nombre": ""}, {"nombre": 3}):
        assert ana.patch("/api/cuenta", json=malo).status_code == 422, malo
    assert ana.get("/api/sesion").json()["usuario"]["nombre"] == "Ana Paz"


GEOMETRICA = "ig_carrusel_pasos_geometrica_6slides"


def test_su_marca_se_guarda_limpia_y_se_exporta(ana):
    assert ana.get("/api/cuenta").json()["usuario"]["marca"] == {}
    r = ana.put("/api/cuenta/marca", json={"nombre": "  Café   Luna ", "usuario": "https://www.instagram.com/Cafe.Luna/?hl=es",
                                           "plantilla": GEOMETRICA, "efecto": "galaxia", "tamano_letra": "grande", "idioma": "pt-BR"})
    esperada = {"nombre": "Café Luna", "usuario": "cafe.luna", "plantilla": GEOMETRICA, "variante": "auto",
                "tamano_letra": "grande", "efecto": "galaxia", "idioma": "pt-BR", "en_imagen": "si"}
    assert r.status_code == 200 and r.json()["usuario"]["marca"] == esperada
    assert _entrar().get("/api/cuenta").json()["usuario"]["marca"] == esperada
    assert ana.get("/api/cuenta/exportar").json()["perfil"]["marca"] == esperada
    assert "marca" not in ana.get("/api/sesion").json()["usuario"]
    # Editar el perfil no la toca.
    assert ana.patch("/api/cuenta", json={"nombre": "Ana Paz"}).json()["usuario"]["marca"] == esperada


@pytest.mark.parametrize("mala", [
    {"usuario": "con espacio"}, {"usuario": "ñandú"}, {"usuario": "a" * 31}, {"usuario": ".luna"}, {"usuario": "a..b"},
    {"nombre": "x" * 61}, {"nombre": 3}, {"plantilla": "no_existe"}, {"plantilla": "poster_evento_4x5"},
    {"variante": "neon"}, {"plantilla": GEOMETRICA, "variante": "no_existe"}, {"efecto": "no_existe"},
    {"tamano_letra": "enorme"}, {"idioma": "fr"}, {"en_imagen": "quizas"}, {"color": "x"}])
def test_una_marca_invalida_no_se_guarda(ana, mala):
    assert ana.put("/api/cuenta/marca", json=mala).status_code == 422
    assert ana.get("/api/cuenta").json()["usuario"]["marca"] == {}


def test_sin_cuentas_no_hay_marca_que_guardar(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", False)
    assert TestClient(app).put("/api/cuenta/marca", json={"nombre": "Luna"}).status_code == 409


def test_cambiar_clave_pide_la_actual(ana):
    assert ana.post("/api/cuenta/clave", json={"actual": "otra cosa 123", "nueva": "nueva clave 456"}).status_code == 403
    assert ana.post("/api/cuenta/clave", json={"actual": CLAVE, "nueva": "corta"}).status_code == 422
    assert ana.post("/api/cuenta/clave", json={"actual": CLAVE, "nueva": "nueva clave 456"}).status_code == 200
    _entrar(clave="nueva clave 456")


def test_quien_entro_con_google_crea_su_clave_sin_pedir_la_actual(ana):
    cuentas = obtener_cuentas()
    beto = cuentas.crear_usuario("beto@ejemplo.com", "Beto")  # solo Google
    cliente = TestClient(app)
    cliente.cookies.set(config.SESION_COOKIE, cuentas.abrir_sesion(beto))
    assert cliente.get("/api/cuenta").json()["usuario"]["tiene_clave"] is False
    assert cliente.post("/api/cuenta/clave", json={"nueva": "clave de beto 1"}).status_code == 200
    _entrar("beto@ejemplo.com", "clave de beto 1")


def test_cerrar_otras_sesiones_deja_la_propia(ana):
    otra = _entrar()
    r = ana.post("/api/cuenta/cerrar-otras")
    assert r.status_code == 200 and r.json()["cerradas"] == 1
    assert ana.get("/api/fuentes").status_code == 200
    assert otra.get("/api/fuentes").status_code == 401


def test_exportar_trae_solo_lo_suyo(ana):
    r = ana.get("/api/cuenta/exportar")
    assert r.status_code == 200 and "attachment" in r.headers["content-disposition"]
    datos = r.json()
    assert datos["perfil"]["email"] == "ana@ejemplo.com" and isinstance(datos["metricas"], list)


def test_eliminar_pide_el_email_y_borra_sus_fuentes(ana):
    ana.post("/api/fuentes", files={"archivo": ("nota.md", b"# Hola\n\nTexto de prueba.", "text/markdown")})
    carpetas = list((config.FUENTES_DIR / "usuarios").glob("*"))
    assert ana.request("DELETE", "/api/cuenta", json={"confirmar": "otra@ejemplo.com"}).status_code == 422
    r = ana.request("DELETE", "/api/cuenta", json={"confirmar": "ANA@ejemplo.com"})
    assert r.status_code == 200
    assert obtener_cuentas().invitado("ana@ejemplo.com") is None
    assert all(not c.exists() for c in carpetas)
    assert TestClient(app).post("/api/sesion", json={"email": "ana@ejemplo.com", "clave": CLAVE}).status_code == 401


def test_sin_cuentas_no_hay_perfil_que_editar(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", False)
    cliente = TestClient(app)
    assert cliente.get("/api/cuenta").json()["editable"] is False
    assert cliente.patch("/api/cuenta", json={"nombre": "X"}).status_code == 409
