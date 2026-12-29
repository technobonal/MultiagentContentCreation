"""E4-2 · El logo de la marca: queda en un círculo legible, se guarda con la cuenta y viaja en el run."""
import io

import pytest
from PIL import Image, ImageDraw

from app import config
from app.almacen import crear_almacen
from app.api.sesion import obtener_cuentas
from app.cuentas import CuentaError
from app.cuentas.logo import LADO, clave_logo, marca_del_run, procesar_logo
from app.events.validador import comprobar_evento
from tests.test_mi_cuenta import ana  # noqa: F401


def _archivo(img, formato="PNG"):
    salida = io.BytesIO()
    img.save(salida, formato)
    return salida.getvalue()


def _transparente(color):
    img = Image.new("RGBA", (600, 200), (0, 0, 0, 0))
    ImageDraw.Draw(img).rectangle((200, 60, 400, 140), fill=color)
    return _archivo(img)


def _abrir(png):
    img = Image.open(io.BytesIO(png))
    assert (img.format, img.size, img.mode) == ("PNG", (LADO, LADO), "RGBA")
    assert img.getpixel((2, 2))[3] == 0 and img.getpixel((LADO // 2, 6))[3] == 255  # círculo: la esquina no se dibuja
    return img


@pytest.mark.parametrize("color, fondo", [
    ((255, 255, 255, 255), (10, 13, 24)), ((15, 15, 20, 255), (255, 255, 255)), ((255, 220, 60, 255), (10, 13, 24))])
def test_un_logo_transparente_lleva_el_fondo_que_lo_destaca(color, fondo):
    img = _abrir(procesar_logo(_transparente(color)))
    assert img.getpixel((LADO // 2, 12))[:3] == fondo
    assert img.getpixel((LADO // 2, LADO // 2))[:3] == color[:3]
    assert img.getpixel((60, LADO // 2))[:3] == color[:3]  # sin el aire del archivo: ocupa el ancho del círculo


def test_con_fondo_liso_lo_extiende_y_una_foto_llena_el_circulo():
    liso = Image.new("RGB", (500, 300), (200, 30, 40))
    ImageDraw.Draw(liso).rectangle((220, 120, 280, 180), fill=(255, 255, 255))
    img = _abrir(procesar_logo(_archivo(liso)))
    assert img.getpixel((LADO // 2, 12))[:3] == (200, 30, 40) and img.getpixel((70, 70))[:3] == (255, 255, 255)
    foto = Image.linear_gradient("L").resize((400, 300)).convert("RGB")
    assert _abrir(procesar_logo(_archivo(foto, "JPEG"))).getpixel((LADO // 2, LADO - 8))[0] > 200


@pytest.mark.parametrize("malo", [b"", b"hola", b"\x89PNG\r\n\x1a\nroto", _archivo(Image.new("RGBA", (50, 50), (0, 0, 0, 0)))])
def test_lo_que_no_es_un_logo_se_rechaza(malo):
    with pytest.raises(CuentaError):
        procesar_logo(malo)


def test_subir_ver_firmar_y_quitar(ana, monkeypatch):  # noqa: F811
    assert ana.put("/api/cuenta/logo", content=_transparente((255, 255, 255, 255))).status_code == 422  # sin marca todavía
    ana.put("/api/cuenta/marca", json={"nombre": "Luna", "usuario": "luna"})
    assert ana.get("/api/cuenta/logo").status_code == 404
    marca = ana.put("/api/cuenta/logo", content=_transparente((255, 255, 255, 255))).json()["usuario"]["marca"]
    assert len(marca["logo"]) == 12 and ana.get("/api/cuenta/logo").headers["content-type"] == "image/png"
    # Volver a guardar la marca (la pantalla manda también la huella) conserva el logo.
    assert ana.put("/api/cuenta/marca", json={**marca, "nombre": "Luna 2"}).json()["usuario"]["marca"]["logo"] == marca["logo"]

    usuario = obtener_cuentas().invitado("ana@ejemplo.com")
    firma, logo = marca_del_run(usuario, obtener_cuentas().almacen)
    assert firma == {"nombre": "Luna 2", "usuario": "luna", "logo": "logo-marca"} and logo.startswith(b"\x89PNG")
    ana.put("/api/cuenta/marca", json={**marca, "en_imagen": "no"})
    assert marca_del_run(obtener_cuentas().invitado("ana@ejemplo.com"), obtener_cuentas().almacen) == ({}, None)

    assert "logo" not in ana.delete("/api/cuenta/logo").json()["usuario"]["marca"]
    assert ana.get("/api/cuenta/logo").status_code == 404 and obtener_cuentas().almacen.leer(clave_logo(usuario.id)) is None
    monkeypatch.setattr("app.api.cuenta.LOGO_MAX_BYTES", 10)
    assert ana.put("/api/cuenta/logo", content=b"x" * 11).status_code == 413


def test_al_eliminar_la_cuenta_se_va_el_logo(ana):  # noqa: F811
    ana.put("/api/cuenta/marca", json={"nombre": "Luna"})
    ana.put("/api/cuenta/logo", content=_transparente((255, 255, 255, 255)))
    clave = clave_logo(obtener_cuentas().invitado("ana@ejemplo.com").id)
    assert obtener_cuentas().almacen.leer(clave) is not None
    assert ana.request("DELETE", "/api/cuenta", json={"confirmar": "ana@ejemplo.com"}).status_code == 200
    assert crear_almacen().leer(clave) is None


def test_la_firma_viaja_en_run_iniciada_y_cumple_el_contrato():
    from app.runs.orquestador_poster import payload_run_iniciada
    from app.runs.registro import Ejecucion

    entrada = {"fuente": {"tipo": "documento", "referencia": "a.txt", "idioma_salida": "es", "atribucion": "Autora", "licencia": "MIT"},
               "destino": {"formato": "poster_4x5", "objetivo": "evento"}}
    ejecucion = Ejecucion("run_abc12345", entrada, None, "real")
    assert "marca" not in payload_run_iniciada(ejecucion)
    ejecucion.marca = {"nombre": "Luna", "usuario": "luna", "logo": "logo-marca"}

    def evento(payload):
        return {"version": "0.1", "run_id": "run_abc12345", "seq": 1, "timestamp": "2026-12-29T10:00:00Z", "origen": "real",
                "agente": "sistema", "tipo": "run_iniciada", "payload": payload}
    bueno = payload_run_iniciada(ejecucion)
    assert not comprobar_evento(evento(bueno))
    assert comprobar_evento(evento({**bueno, "marca": {"usuario": "Con Espacio"}}))
