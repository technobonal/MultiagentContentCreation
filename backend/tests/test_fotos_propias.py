"""SD1f-5 · Fotos propias en los huecos de la plantilla: asignación, disposición, recorte y 422 al crear el run."""

import io
import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from app import config
from app.agentes.foto_de_fuente import Disposicion, Hueco
from app.agentes.fotos_propias import (
    LICENCIA_PROPIA, asignar_huecos, elegir_disposicion, faltantes, preparar_fotos_propias, recortar,
)
from app.main import app

EJEMPLO = Path(__file__).resolve().parents[2] / "contracts" / "input" / "examples" / "valido_fotos_propias_sin_rol.json"
HUECOS = [
    Hueco(1, "imagen_portada", 1080, 700, alternativas=(Disposicion("alta", 1080, 1000, 0.1),)),
    Hueco(2, "imagen_producto", 900, 600),
    Hueco(3, "imagen_apoyo_3", 900, 600),
]


def _imagen(tam: tuple[int, int], formato: str = "JPEG", modo: str = "RGB") -> bytes:
    buf = io.BytesIO()
    Image.new(modo, tam, (200, 50, 120, 0) if modo == "RGBA" else (200, 50, 120)).save(buf, format=formato)
    return buf.getvalue()


def test_asigna_por_rol_y_despues_en_orden_de_slide():
    imagenes = [{"archivo": "a.jpg"}, {"archivo": "b.jpg", "rol": "imagen_portada"}, {"archivo": "c.jpg"}]
    asignadas = [(h.campo, i["archivo"]) for h, i in asignar_huecos(imagenes, HUECOS)]
    assert asignadas == [("imagen_portada", "b.jpg"), ("imagen_producto", "a.jpg"), ("imagen_apoyo_3", "c.jpg")]


def test_slide_pide_su_hueco_y_deja_libre_el_anterior():
    # SD1f-6: la tira deja el slide 2 para el PDF; la sin slide toma el primer hueco libre (portada).
    imagenes = [{"archivo": "a.jpg", "slide": 3}, {"archivo": "b.jpg"}, {"archivo": "c.jpg", "slide": 3}]
    asignadas = [(h.slide, i["archivo"]) for h, i in asignar_huecos(imagenes, HUECOS)]
    assert asignadas == [(1, "b.jpg"), (3, "a.jpg")]  # c.jpg pidió un hueco ya tomado


def test_las_que_sobran_quedan_afuera():
    imagenes = [{"archivo": f"{n}.jpg"} for n in range(5)]
    assert len(asignar_huecos(imagenes, HUECOS)) == 3


def test_elige_la_disposicion_de_proporcion_mas_cercana():
    assert elegir_disposicion(HUECOS[0], 1600, 1000).id == "base"   # apaisada: la de la plantilla
    assert elegir_disposicion(HUECOS[0], 1000, 1000).id == "alta"   # cuadrada: la alta, pese al castigo


def test_recorta_al_tamano_exacto_y_aplana_la_transparencia():
    datos = recortar(_imagen((300, 300), "PNG", "RGBA"), 120, 80)
    with Image.open(io.BytesIO(datos)) as img:
        assert img.format == "JPEG" and img.size == (120, 80)
        assert img.getpixel((60, 40)) == pytest.approx((255, 255, 255), abs=2)  # transparente → blanco


def test_prepara_las_que_existen_con_su_licencia(tmp_path):
    (tmp_path / "equipo.jpg").write_bytes(_imagen((1600, 1000)))
    imagenes = [{"archivo": "equipo.jpg", "licencia": "Foto de Ana"}, {"archivo": "no_esta.jpg"}]
    fotos = preparar_fotos_propias(imagenes, HUECOS, tmp_path)
    assert list(fotos) == ["imagen_portada"]  # la que falta se salta y no corre a la siguiente
    foto = fotos["imagen_portada"]
    assert foto.licencia == "Foto de Ana" and foto.disposicion == "base" and foto.pagina is None
    with Image.open(io.BytesIO(foto.datos)) as img:
        assert img.size == (1080, 700)
    assert faltantes(imagenes, tmp_path) == ["no_esta.jpg"]


def test_para_el_reel_la_foto_va_entera_y_solo_se_achica(tmp_path):
    (tmp_path / "ancha.jpg").write_bytes(_imagen((3000, 1000)))
    (tmp_path / "chica.jpg").write_bytes(_imagen((300, 400)))
    fotos = preparar_fotos_propias([{"archivo": "ancha.jpg"}, {"archivo": "chica.jpg"}], HUECOS, tmp_path, lado_entera=1280)
    tamanos = [Image.open(io.BytesIO(f.datos)).size for f in fotos.values()]
    assert tamanos == [(1280, 427), (300, 400)]


def test_sin_licencia_valida_usa_la_generica(tmp_path):
    (tmp_path / "x.png").write_bytes(_imagen((50, 50), "PNG"))
    fotos = preparar_fotos_propias([{"archivo": "x.png", "licencia": "a"}], HUECOS, tmp_path)
    assert fotos["imagen_portada"].licencia == LICENCIA_PROPIA


def test_crear_run_con_una_foto_que_no_esta_responde_422(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path)
    entrada = {k: v for k, v in json.loads(EJEMPLO.read_text(encoding="utf-8")).items() if k != "$comment"}
    r = TestClient(app).post("/api/runs", json=entrada)
    assert r.status_code == 422
    assert any("equipo.jpg" in m for m in r.json()["motivos"]), r.json()
