"""«Usuarios» del administrador: totales, crecimiento por semana y piezas de cada uno."""
from datetime import datetime

from fastapi.testclient import TestClient

from app import config
from app.api.sesion import obtener_cuentas
from app.almacen import crear_almacen
from app.cuentas import Cuentas, estadisticas
from app.main import app

DIA = 24 * 3600
AHORA = datetime(2026, 12, 23, 15).timestamp()  # miércoles


def _crear(email, dias, verificado=True):
    return Cuentas(crear_almacen(), lambda: AHORA - dias * DIA).crear_usuario(email, email[:3], verificado=verificado)


def _iso(dias):
    return datetime.fromtimestamp(AHORA - dias * DIA).astimezone().isoformat()


def test_resumen(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "CUENTAS_DUENO_LEGADO", "frank@ejemplo.com")
    _crear("frank@ejemplo.com", 200)
    ana = _crear("ana@ejemplo.com", 20)
    _crear("sin@ejemplo.com", 1, verificado=False)
    monkeypatch.setattr(estadisticas, "leer_metricas", lambda _: [
        {"dueno": ana.id, "fecha": _iso(40)}, {"dueno": ana.id, "fecha": _iso(3)}, {"fecha": _iso(90)},
        {"dueno": "u_borrada", "fecha": _iso(1)}, {"dueno": ana.id, "fecha": "rota"},
    ])
    r = estadisticas.resumen_usuarios(AHORA)
    assert (r["total"], r["nuevos_7"], r["nuevos_30"], r["sin_confirmar"], r["activos_30"]) == (3, 1, 2, 1, 1)
    assert [(f["email"][:3], f["piezas"]) for f in r["filas"]] == [("sin", 0), ("ana", 3), ("fra", 1)]
    assert r["filas"][0]["ultima"] is None and abs(r["filas"][1]["ultima"] - (AHORA - 3 * DIA)) < 1
    s = r["semanas"]
    assert len(s) == 12 and s[-1] == {"desde": "2026-12-21", "nuevos": 1, "total": 3}
    assert s[0]["total"] == 1 and sum(x["nuevos"] for x in s) == 2


def test_solo_el_administrador(monkeypatch):
    monkeypatch.setattr(config, "CUENTAS", True)
    monkeypatch.setattr(config, "ADMIN_EMAILS", {"frank@ejemplo.com"})
    cuentas, c = obtener_cuentas(), TestClient(app)
    assert c.get("/api/admin/usuarios").status_code == 401
    for email, estado in (("ana@ejemplo.com", 403), ("frank@ejemplo.com", 200)):
        c.cookies.set(config.SESION_COOKIE, cuentas.abrir_sesion(cuentas.crear_usuario(email, "x", "una clave larga")))
        r = c.get("/api/admin/usuarios")
        assert r.status_code == estado and "hash_clave" not in r.text
