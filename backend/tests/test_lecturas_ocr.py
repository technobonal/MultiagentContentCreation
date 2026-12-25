"""RV3m · La lectura del OCR se guarda: el mismo PDF no se lee dos veces, ni después de reiniciar el servidor."""
import asyncio
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest
from test_almacen_oci import HOY
from test_foto_de_fuente import H_PRODUCTO, jpeg, pdf
from test_fuentes_en_la_nube import nube_falsa  # noqa: F401 - fixture
from test_ocr_pdf import FRASE, motor_falso, pdf_solo_imagen

from app import config
from app.agentes.foto_de_fuente import preparar_fotos
from app.almacen import AlmacenError, crear_almacen
from app.fuentes import lecturas_ocr, nube, ocr_pdf
from app.fuentes.cargador_fuente import cargar_fuente
from app.fuentes.lecturas_ocr import borrar_de, dueno_de_carpeta, vencer_lecturas


@pytest.fixture
def ocr(monkeypatch, tmp_path):
    """El motor por defecto es falso y cuenta sus llamadas; `reiniciar` vacía la memoria del proceso."""
    llamadas = []
    monkeypatch.setattr(config, "FUENTES_DIR", tmp_path / "fuentes")
    monkeypatch.setattr(ocr_pdf, "_lectura_completa", True)
    monkeypatch.setattr(ocr_pdf, "motor_por_defecto", lambda: lambda imagen: llamadas.append(1) or motor_falso(imagen))

    def reiniciar():
        monkeypatch.setattr(ocr_pdf, "_CACHE_OCR", {})
        llamadas.clear()

    reiniciar()
    ana = tmp_path / "fuentes" / "usuarios" / "ana"
    ana.mkdir(parents=True)
    return SimpleNamespace(llamadas=llamadas, reiniciar=reiniciar, ana=ana)


def test_despues_de_reiniciar_no_se_vuelve_a_leer_ni_con_otro_nombre(ocr):
    datos = pdf_solo_imagen(2)
    (ocr.ana / "a.pdf").write_bytes(datos)
    primera = cargar_fuente("a.pdf", ocr.ana)
    assert ocr.llamadas and FRASE in primera.texto
    ocr.reiniciar()
    (ocr.ana / "a (2).pdf").write_bytes(datos)
    segunda = cargar_fuente("a (2).pdf", ocr.ana)
    assert ocr.llamadas == [] and (segunda.texto, segunda.paginas) == (primera.texto, primera.paginas)


def test_un_pdf_cambiado_con_el_mismo_nombre_se_lee_de_nuevo(ocr):
    (ocr.ana / "a.pdf").write_bytes(pdf_solo_imagen(1))
    cargar_fuente("a.pdf", ocr.ana)
    ocr.reiniciar()
    (ocr.ana / "a.pdf").write_bytes(pdf_solo_imagen(2))
    cargar_fuente("a.pdf", ocr.ana)
    assert ocr.llamadas


def test_las_fotos_usan_lo_que_ya_leyo_el_texto(ocr):
    (ocr.ana / "a.pdf").write_bytes(pdf([(jpeg(2400, 1500), None)]))
    cargar_fuente("a.pdf", ocr.ana)
    assert ocr.llamadas
    ocr.reiniciar()
    asyncio.run(preparar_fotos(SimpleNamespace(referencia="a.pdf"), [H_PRODUCTO], carpeta=ocr.ana))
    assert ocr.llamadas == []


def test_cada_dueno_tiene_lo_suyo_y_una_carpeta_ajena_no_guarda(ocr, tmp_path):
    assert dueno_de_carpeta(config.FUENTES_DIR) == "local"
    assert dueno_de_carpeta(ocr.ana) == "ana" == dueno_de_carpeta(config.SUBIDAS_TEMP_DIR / "ana")
    (tmp_path / "a.pdf").write_bytes(pdf_solo_imagen(1))
    cargar_fuente("a.pdf", tmp_path)
    assert crear_almacen().listar("lecturas/") == []
    for carpeta in (ocr.ana, config.FUENTES_DIR):  # la segunda sale de la memoria del proceso y también se guarda
        (carpeta / "a.pdf").write_bytes(pdf_solo_imagen(1))
        cargar_fuente("a.pdf", carpeta)
    assert borrar_de("ana") == 1
    assert [c.split("/")[1] for c in crear_almacen().listar("lecturas/")] == ["local"]


@pytest.mark.parametrize("roto", [b"{", b"[]", b'{"paginas": {"0": {"ancho": 0, "alto": 1, "lineas": []}}}',
                                  b'{"paginas": {"0": {"ancho": 9, "alto": 9, "lineas": [[1, 2]]}}}'])
def test_una_lectura_danada_se_lee_de_nuevo_y_se_repara(ocr, roto):
    (ocr.ana / "a.pdf").write_bytes(pdf_solo_imagen(1))
    cargar_fuente("a.pdf", ocr.ana)
    clave, = crear_almacen().listar("lecturas/")
    crear_almacen().guardar(clave, roto)
    for esperadas in (1, 0):
        ocr.reiniciar()
        assert FRASE in cargar_fuente("a.pdf", ocr.ana).texto and len(ocr.llamadas) == esperadas


def test_si_el_almacen_falla_el_pdf_se_lee_igual(ocr, monkeypatch):
    def falla():
        raise AlmacenError("sin nube")

    monkeypatch.setattr(lecturas_ocr, "crear_almacen", falla)
    (ocr.ana / "a.pdf").write_bytes(pdf_solo_imagen(1))
    assert FRASE in cargar_fuente("a.pdf", ocr.ana).texto


def test_otra_version_del_ocr_o_una_lectura_incompleta_no_se_reusan(ocr, monkeypatch):
    (ocr.ana / "a.pdf").write_bytes(pdf_solo_imagen(1))
    monkeypatch.setattr(ocr_pdf, "_lectura_completa", False)  # sin el modelo latino: puede haber palabras pegadas
    cargar_fuente("a.pdf", ocr.ana)
    assert crear_almacen().listar("lecturas/") == []
    monkeypatch.setattr(ocr_pdf, "_lectura_completa", True)
    cargar_fuente("a.pdf", ocr.ana)
    ocr.reiniciar()
    monkeypatch.setattr(lecturas_ocr, "VERSION_OCR", 999)
    cargar_fuente("a.pdf", ocr.ana)
    assert ocr.llamadas


def test_si_se_corta_a_la_mitad_queda_lo_leido(ocr, monkeypatch):
    import pymupdf

    datos = pdf_solo_imagen(2)
    leer = ocr_pdf._leer_pagina
    monkeypatch.setattr(ocr_pdf, "_leer_pagina", lambda p, m: leer(p, m) if p.number == 0 else 1 / 0)
    with pymupdf.open(stream=datos, filetype="pdf") as doc, pytest.raises(ZeroDivisionError):
        ocr_pdf.leer_paginas(doc, None, lecturas_ocr.lecturas_de(ocr.ana, datos))
    assert lecturas_ocr.lecturas_de(ocr.ana, datos).obtener(0).lineas[0][1] == FRASE


def test_se_va_con_su_pdf_cuando_vence(nube_falsa, ocr, monkeypatch):  # noqa: F811
    _, almacen = nube_falsa
    datos = pdf_solo_imagen(1)
    almacen.guardar("subidas/ana/fuentes/a.pdf", datos)
    cargar_fuente("a.pdf", nube.carpeta_de("ana"))
    assert len(almacen.listar("lecturas/ana/")) == 1
    monkeypatch.setattr(config, "SUBIDAS_DIAS", 20)
    assert nube.vencer_subidas(HOY + timedelta(days=20)) == 1
    assert almacen.listar("") == []


def test_una_lectura_suelta_tambien_vence(ocr, monkeypatch):
    (ocr.ana / "a.pdf").write_bytes(pdf_solo_imagen(1))
    cargar_fuente("a.pdf", ocr.ana)
    monkeypatch.setattr("app.fuentes.nube._plazo", lambda: timedelta(days=20))
    ahora = datetime.now(timezone.utc)
    assert vencer_lecturas(ahora + timedelta(days=19)) == 0 and vencer_lecturas(ahora + timedelta(days=21)) == 1
