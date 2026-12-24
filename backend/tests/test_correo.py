"""SD4 · Emails: recuperar la contraseña y avisar los videos por vencer, con un servidor SMTP de mentira."""
import re
import smtplib
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from app import config, correo
from app.almacen import crear_almacen, inventario
from app.api.sesion import obtener_cuentas
from app.correo import vencimientos
from app.cuentas import RECUPERAR_DURACION_SEG, RECUPERAR_MAX_DIA, CuentaError, Cuentas
from app.main import app

VIEJA, NUEVA = "clave vieja 123", "clave nueva 456"


class Smtp:
    enviados: list = []
    falla: Exception | None = None
    rechaza: tuple = ()

    def __init__(self, servidor, puerto, **_):
        self.cifrado = False

    def __enter__(self):
        return self

    def __exit__(self, *_):
        return None

    def starttls(self, context):
        self.cifrado = True

    def login(self, usuario, clave):
        assert self.cifrado, "la clave nunca viaja sin cifrar"
        if Smtp.falla:
            raise Smtp.falla

    def send_message(self, m):
        if m["To"] in Smtp.rechaza:
            raise smtplib.SMTPRecipientsRefused({})
        Smtp.enviados.append(m)


@pytest.fixture(autouse=True)
def casilla(monkeypatch):
    Smtp.enviados, Smtp.falla, Smtp.rechaza = [], None, ()
    monkeypatch.setattr(smtplib, "SMTP", Smtp)
    for k, v in (("SMTP_SERVIDOR", "smtp.ejemplo"), ("SMTP_PUERTO", 587), ("SMTP_USUARIO", "u"), ("SMTP_CLAVE", "secreta"),
                 ("CORREO_REMITENTE", "hola@ejemplo.com"), ("URL_PUBLICA", "https://fidalia.ejemplo"), ("CUENTAS", True)):
        monkeypatch.setattr(config, k, v)
    return Smtp.enviados


def _ana(verificado=True):
    return obtener_cuentas().crear_usuario("ana@ejemplo.com", "Ana <b>", VIEJA, verificado)


def _codigo(mensaje):
    return re.search(r"https://fidalia\.ejemplo/#/clave/(\S+)", mensaje.get_body(("plain",)).get_content())[1]


def test_recuperar_de_punta_a_punta(casilla):
    ana = _ana(verificado=False)
    intruso, c = TestClient(app), TestClient(app)
    assert intruso.post("/api/sesion", json={"email": ana.email, "clave": VIEJA}).status_code == 200
    casilla.clear()  # el código para confirmar el email (test_confirmar_email.py)
    r = c.post("/api/sesion/recuperar", json={"email": " ANA@ejemplo.com "}, headers={"Host": "malo.ejemplo"})
    assert r.status_code == 202 and [m["To"] for m in casilla] == [ana.email]
    html = casilla[0].get_body(("html",)).get_content()
    assert "malo.ejemplo" not in casilla[0].as_string() and "Ana" not in html  # sin confirmar: el nombre pudo escribirlo otro
    codigo = _codigo(casilla[0])

    corta = c.post("/api/sesion/clave-nueva", json={"codigo": codigo, "clave": "corta"})
    assert corta.status_code == 422 and "10" in corta.json()["detail"]  # y el código sigue sirviendo
    assert c.post("/api/sesion/clave-nueva", json={"codigo": codigo, "clave": NUEVA}).status_code == 200
    assert c.get("/api/cuenta").json()["usuario"]["verificado"] is True
    assert intruso.get("/api/cuenta").status_code == 401  # las sesiones de antes se cierran
    assert c.post("/api/sesion/clave-nueva", json={"codigo": codigo, "clave": "otra más 789"}).status_code == 422
    for clave, estado in ((VIEJA, 401), (NUEVA, 200)):
        assert TestClient(app).post("/api/sesion", json={"email": ana.email, "clave": clave}).status_code == estado


def test_no_revela_quien_esta_registrado(casilla):
    _ana()
    c = TestClient(app)
    a, b = (c.post("/api/sesion/recuperar", json={"email": e}) for e in ("ana@ejemplo.com", "nadie@ejemplo.com"))
    assert (a.status_code, a.json()) == (b.status_code, b.json()) and len(casilla) == 1
    assert "Ana &lt;b&gt;" in casilla[0].get_body(("html",)).get_content()  # el nombre va escapado
    Smtp.falla = smtplib.SMTPAuthenticationError(535, b"u secreta")
    assert c.post("/api/sesion/recuperar", json={"email": "ana@ejemplo.com"}).status_code == 202


def test_vence_tiene_tope_y_el_nuevo_anula_al_anterior():
    reloj = [1_000_000.0]
    cuentas = Cuentas(crear_almacen(), lambda: reloj[0])
    ana = cuentas.crear_usuario("ana@ejemplo.com", "Ana", VIEJA)
    _, primero = cuentas.pedir_recuperacion(ana.email)
    assert cuentas.pedir_recuperacion(ana.email) is None  # enseguida, no
    reloj[0] += 61
    _, segundo = cuentas.pedir_recuperacion(ana.email)
    for malo in (primero, "", "x", f"{ana.id}.", f"{ana.id}.otro", "u_ff.x", "../usuarios.x", "u_ñ.é"):
        with pytest.raises(CuentaError):
            cuentas.recuperar(malo, NUEVA)
    reloj[0] += RECUPERAR_DURACION_SEG
    with pytest.raises(CuentaError):
        cuentas.recuperar(segundo, NUEVA)
    for _ in range(RECUPERAR_MAX_DIA - 2):
        reloj[0] += 61
        assert cuentas.pedir_recuperacion(ana.email)
    reloj[0] += 61
    assert cuentas.pedir_recuperacion(ana.email) is None
    reloj[0] += 24 * 3600
    assert cuentas.pedir_recuperacion(ana.email)


def test_sin_configurar_no_se_ofrece(monkeypatch, casilla):
    c = TestClient(app)
    assert c.get("/api/sesion").json()["recuperar"] is True
    monkeypatch.setattr(config, "SMTP_CLAVE", "")
    assert c.get("/api/sesion").json()["recuperar"] is False
    assert c.post("/api/sesion/recuperar", json={"email": "a@b.co"}).status_code == 503
    with pytest.raises(correo.CorreoError):
        correo.enviar(correo.armar("a@b.co", "x", ["y"]))


def test_los_errores_no_muestran_credenciales():
    for falla in (smtplib.SMTPAuthenticationError(535, b"secreta"), OSError("secreta"), smtplib.SMTPServerDisconnected("secreta")):
        Smtp.falla = falla
        with pytest.raises(correo.CorreoError) as exc:
            correo.enviar(correo.armar("a@b.co", "x", ["y"]))
        assert "secreta" not in str(exc.value) and "a@b.co" not in str(exc.value)
    with pytest.raises(correo.CorreoError):
        correo.armar("a@b.co\nBcc: otro@b.co", "x", ["y"])


def test_avisa_los_videos_por_vencer_una_sola_vez(monkeypatch, casilla):
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "frank@ejemplo.com")
    cuentas, almacen = obtener_cuentas(), crear_almacen()
    ana = _ana()
    cuentas.crear_usuario("frank@ejemplo.com", "Frank")
    cuentas.crear_usuario("sin@ejemplo.com", "Sin", VIEJA, False)
    sin = cuentas.invitado("sin@ejemplo.com")
    monkeypatch.setattr(inventario, "_duenos", {"r1": ana.id, "r2": ana.id, "r3": "local", "r4": sin.id})
    for r in ("r1", "r2", "r3", "r4"):
        almacen.guardar(f"videos/{r}/v.mp4", b"x")
    vence = (datetime.now(timezone.utc) + timedelta(days=6)).isoformat()
    videos = [{"run_id": r, "nombre": "v.mp4", "vence": vence} for r in ("r1", "r3", "r4")]
    monkeypatch.setattr(vencimientos, "por_vencer", lambda runs: videos)

    Smtp.falla = OSError()
    assert vencimientos.avisar_vencimientos(1e9) == 0 and casilla == []
    Smtp.falla = None  # lo que falló se reintenta
    Smtp.rechaza = ("ana@ejemplo.com",)  # una dirección que rebota no frena a los demás
    assert vencimientos.avisar_vencimientos(1e9) == 1
    Smtp.rechaza = ()
    assert vencimientos.avisar_vencimientos(1e9) == 1
    assert sorted(m["To"] for m in casilla) == ["ana@ejemplo.com", "frank@ejemplo.com"]  # nunca al email sin probar
    assert vencimientos.avisar_vencimientos(1e9 + 30 * 86400) == 0
    videos.append({"run_id": "r2", "nombre": "v.mp4", "vence": vence})
    assert vencimientos.avisar_vencimientos(1e9 + 86400) == 0  # espera 3 días entre dos emails
    assert vencimientos.avisar_vencimientos(1e9 + 3 * 86400) == 1
    assert casilla[-1]["Subject"] == "2 videos tuyos se borran pronto"


def test_los_emails_salen_en_el_idioma_de_la_persona(monkeypatch, casilla):
    cuentas, ana = obtener_cuentas(), _ana()
    cuentas.actualizar_perfil(ana.id, idioma="pt-BR")
    TestClient(app).post("/api/sesion/recuperar", json={"email": ana.email})
    monkeypatch.setattr(inventario, "_duenos", {"r1": ana.id})
    crear_almacen().guardar("videos/r1/v.mp4", b"x")
    monkeypatch.setattr(vencimientos, "por_vencer", lambda runs: [{"run_id": "r1", "nombre": "v.mp4", "vence": "2027-03-10T12:00:00+00:00"}])
    assert vencimientos.avisar_vencimientos(1e9) == 1
    clave, aviso = casilla
    assert clave["Subject"] == "Crie uma nova senha" and _codigo(clave)
    assert aviso["Subject"] == "Um vídeo seu será apagado em breve"
    assert "10 de março" in aviso.get_body(("plain",)).get_content()
    for m in casilla:
        assert 'lang="pt-BR"' in m.get_body(("html",)).get_content()


def test_los_dos_idiomas_tienen_los_mismos_textos():
    from app.api.sesion import _RECUPERACION
    from app.cuentas import IDIOMAS

    assert set(vencimientos._TEXTOS) == set(_RECUPERACION) == set(IDIOMAS)
    assert vencimientos._TEXTOS["es"].keys() == vencimientos._TEXTOS["pt-BR"].keys()
    assert len(vencimientos._TEXTOS["pt-BR"]["meses"].split()) == 12


def test_avisa_al_arrancar_si_hay_correo_pero_no_url_publica(monkeypatch):
    from app import correo
    monkeypatch.setattr(config, "URL_PUBLICA", "")
    assert "URL_PUBLICA" in correo.aviso_sin_url_publica()
    monkeypatch.setattr(config, "URL_PUBLICA", "https://fidalia.ejemplo")
    assert correo.aviso_sin_url_publica() is None and correo.base() == "https://fidalia.ejemplo"
