"""F4 tanda 3 · El crítico visual mira los slides armados (a pedido) y solo avisa: sin red ni navegador."""
import asyncio
import io

import pytest
from PIL import Image

from app.agentes.cliente_asesor import AsesorNoDisponible
from app.agentes.critico_revision import _problemas, reducir, revisar_slides
from app.api import rutas
from app.events.validador import comprobar_evento
from app.main import app
from app.render.exportar import ExportarError
from app.runs.semaforo import informe
from tests.test_rutas import ajustes, cliente_http, correr, falsos, kit_de_prueba, registro  # noqa: F401
from tests.test_rutas_aprobacion import _post, _run_esperando


def _png(alto=1350):
    salida = io.BytesIO()
    Image.new("RGB", (alto * 1080 // 1350, alto), "white").save(salida, format="PNG")
    return salida.getvalue()


class CriticoFalso:
    """Responde por slide (lo lee del texto del pedido); `fallan` no pueden revisarse."""

    def __init__(self, por_slide=None, fallan=()):
        self.por_slide, self.fallan, self.pedidos = por_slide or {}, set(fallan), []

    async def pedir(self, sistema, usuario, validar):
        slide = int(usuario[0]["text"].split()[3])
        self.pedidos.append(slide)
        if slide in self.fallan:
            raise AsesorNoDisponible("sin modelo")
        dato = {"problemas": self.por_slide.get(slide, [])}
        assert validar(dato)
        return dato, "@cf/falso"


# ---------------------------- el agente ----------------------------

def test_solo_valen_los_tipos_conocidos_uno_por_clase_y_dos_por_slide():
    assert _problemas({"problemas": "nada"}) is None
    problemas = _problemas({"problemas": [
        {"tipo": "recorte", "explicacion": "  Corta  la cara "}, {"tipo": "recorte", "explicacion": "otra vez"},
        {"tipo": "inventado", "explicacion": "x"}, {"tipo": "calidad", "explicacion": ""},
        {"tipo": "texto_tapa", "explicacion": "Tapa el producto"}, {"tipo": "desentona", "explicacion": "y"},
    ]})
    assert problemas == [{"tipo": "recorte", "explicacion": "Corta la cara"},
                         {"tipo": "texto_tapa", "explicacion": "Tapa el producto"}]


def test_la_captura_viaja_chica_y_en_jpeg():
    with Image.open(io.BytesIO(reducir(_png()))) as imagen:
        assert (imagen.format, imagen.height) == ("JPEG", 640)


def test_un_slide_que_no_se_pudo_revisar_no_cuenta_y_sin_ninguno_no_hay_revision():
    critico = CriticoFalso({3: [{"tipo": "recorte", "explicacion": "Corta la cara de la mujer"}]}, fallan={5})
    payload = asyncio.run(revisar_slides(critico, {3: _png(), 5: _png(), 1: _png()}))
    assert payload == {"modelo": "@cf/falso", "slides_revisados": 2,
                       "alertas": [{"slide": 3, "tipo": "recorte", "explicacion": "Corta la cara de la mujer"}]}
    try:
        asyncio.run(revisar_slides(CriticoFalso(fallan={1}), {1: _png()}))
        raise AssertionError("debía fallar")
    except AsesorNoDisponible:
        pass


# ---------------------------- semáforo ----------------------------

def _evento(seq, tipo, slide=None, agente="director_arte", **payload):
    e = {"seq": seq, "tipo": tipo, "agente": agente, "payload": payload}
    if slide is not None:
        e["slide"] = slide
    return e


def test_una_alerta_pone_el_slide_en_rojo_hasta_que_se_cambia_su_texto():
    base = [
        _evento(0, "texto_propuesto", 2, agente="redactor", campo="titulo", texto="Hola"),
        _evento(1, "escribir_texto", 2, campo="titulo", texto="Hola"),
        _evento(2, "verificacion_fidelidad", 2, agente="revisor", veredicto="no_aplica", afirmacion="Hola"),
        _evento(3, "revision_visual", agente="critico_visual", modelo="m", slides_revisados=1,
                alertas=[{"slide": 2, "tipo": "texto_tapa", "explicacion": "El título tapa la cara"}]),
    ]
    rojo = informe(base)
    assert not rojo["visto_bueno"]
    assert rojo["slides"][0]["motivos"] == ["Alerta del crítico visual (el texto tapa la foto): El título tapa la cara"]
    assert rojo["critico_visual"] == {"revisiones": 1, "modelo": "m", "slides_revisados": 1}
    cambiado = [*base, _evento(4, "editada", 2, agente="humano", campo="titulo", texto_despues="Hola!"),
                _evento(5, "verificacion_fidelidad", 2, agente="revisor", veredicto="no_aplica", afirmacion="Hola!")]
    assert informe(cambiado)["visto_bueno"]


# ---------------------------- endpoint ----------------------------

def _revisar(registro, critico, monkeypatch, capturar=None, con_foto=True, esperando=True):
    app.dependency_overrides[rutas.obtener_cliente_critico] = lambda: critico
    monkeypatch.setattr(rutas, "capturar_slides", capturar or (lambda url, run_id, revision, cookies=None: [_png(10)] * 6))

    async def escenario():
        ej = await _run_esperando(registro, esperando)
        if con_foto:
            ej.eventos.append({**ej.eventos[-1], "seq": len(ej.eventos) + 1, "tipo": "colocar_imagen", "slide": 1})
        async with cliente_http() as c:
            return ej, await c.post(f"/api/runs/{ej.run_id}/critico_visual")

    try:
        return correr(escenario())
    finally:
        app.dependency_overrides.pop(rutas.obtener_cliente_critico, None)


def test_la_revision_queda_como_evento_valido_y_bloquea_la_aprobacion_normal(falsos, registro, monkeypatch):
    critico = CriticoFalso({1: [{"tipo": "recorte", "explicacion": "Corta la cabeza"}]})
    ej, r = _revisar(registro, critico, monkeypatch)
    assert r.status_code == 200 and not r.json()["visto_bueno"] and critico.pedidos == [1]  # solo los slides con foto
    evento = ej.eventos[-1]
    assert (evento["tipo"], evento["agente"]) == ("revision_visual", "critico_visual") and comprobar_evento(evento) == []
    assert not ej.revisando_visual and correr(_post(ej.run_id, json={})).status_code == 422


def _falla(url, run_id, revision, cookies=None):
    raise ExportarError("La página no pudo dibujar el carrusel.")


@pytest.mark.parametrize("opciones, codigo", [
    ({"con_foto": False}, 422),  # nada que mirar
    ({"esperando": False}, 409),  # solo mientras espera la decisión
    ({"capturar": _falla}, 502),  # no se pudo fotografiar el carrusel
    ({"critico": CriticoFalso(fallan={1})}, 503),  # ningún modelo pudo revisar
])
def test_si_no_se_puede_revisar_no_se_registra_nada(falsos, registro, monkeypatch, opciones, codigo):
    critico = opciones.pop("critico", CriticoFalso())
    ej, r = _revisar(registro, critico, monkeypatch, **opciones)
    assert r.status_code == codigo and not ej.revisando_visual
    assert not any(e["tipo"] == "revision_visual" for e in ej.eventos)
