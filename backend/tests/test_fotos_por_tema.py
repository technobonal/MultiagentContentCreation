"""F4 tanda 1 · La foto de la misma página que el texto del slide (sin modelos: por la página del PDF)."""
import pymupdf

from app.agentes.foto_de_fuente import (
    BONO_TEMA, BONO_TEMA_VECINA, FotoPreparada, FotosElegidas, Hueco, bono_tema, reasignar_por_tema,
)
from app.fuentes.cargador_fuente import cargar_fuente


def _pdf(tmp_path, paginas):
    doc = pymupdf.open()
    for texto in paginas:
        doc.new_page().insert_text((72, 72), texto)
    ruta = tmp_path / "folleto.pdf"
    doc.save(ruta)
    return ruta


def test_cada_trozo_del_pdf_sabe_de_que_pagina_sale(tmp_path):
    paginas = ["La piscina del edificio " * 4, "Rutas y accesos a la ciudad " * 4, "Espacios para trabajar " * 4]
    fuente = cargar_fuente("folleto.pdf", carpeta=_pdf(tmp_path, paginas).parent, max_chars=200)
    assert [n for _, n in fuente.paginas] == [1, 2, 3]
    assert fuente.pagina_de(fuente.texto.index("Rutas")) == 2
    assert fuente.pagina_de(fuente.texto.index("Espacios")) == 3
    # Un fragmento que junta el final de una página con la siguiente toca las dos.
    ultimo = len(fuente.fragmentos) - 1
    assert 3 in fuente.paginas_de_fragmentos([ultimo]) and fuente.paginas_de_fragmentos([0]) >= {1}
    assert fuente.paginas_de_fragmentos([99]) == set()


def test_un_texto_plano_no_tiene_paginas(tmp_path):
    (tmp_path / "nota.txt").write_text("Hola mundo", encoding="utf-8")
    fuente = cargar_fuente("nota.txt", carpeta=tmp_path)
    assert fuente.paginas == () and fuente.pagina_de(0) is None


def test_el_bono_premia_la_misma_pagina_y_un_poco_la_vecina():
    assert bono_tema(3, {3}) == BONO_TEMA
    assert bono_tema(4, {3}) == BONO_TEMA_VECINA
    assert bono_tema(7, {3}) == 0.0
    assert bono_tema(3, set()) == 0.0


def _foto(pagina, disposicion="base"):
    return FotoPreparada(b"jpg", "image/jpeg", pagina, f"p{pagina}", disposicion)


def _elegidas(asignadas, opciones):
    huecos = [Hueco(2, "foto_2", 1080, 600), Hueco(3, "foto_3", 1080, 600)]
    fotos = FotosElegidas({huecos[n].campo: opciones[(n, sha)][2] for n, sha in asignadas.items()})
    fotos.huecos, fotos.imagenes, fotos.opciones = huecos, ["a", "b"], opciones
    return fotos


def test_cada_foto_va_al_slide_que_cita_su_pagina():
    # Caso de run_843635e2: el slide 3 cita la página 7 y le había tocado la foto de la página 1.
    opciones = {(0, "a"): (0.9, 900, _foto(7)), (0, "b"): (0.8, 900, _foto(1)),
                (1, "a"): (0.9, 900, _foto(7)), (1, "b"): (0.8, 900, _foto(1))}
    antes = _elegidas({0: "a", 1: "b"}, opciones)
    despues = reasignar_por_tema(antes, {2: {1}, 3: {7}})
    assert despues["foto_2"].pagina == 1 and despues["foto_3"].pagina == 7


def test_no_cambia_la_disposicion_ni_deja_un_hueco_vacio():
    # La foto de la página citada solo existe con OTRA disposición: el redactor ya escribió con la elegida.
    opciones = {(0, "a"): (0.9, 900, _foto(1)), (0, "b"): (0.9, 900, _foto(7, "alta")),
                (1, "a"): (0.9, 900, _foto(1)), (1, "b"): (0.9, 900, _foto(5))}
    antes = _elegidas({0: "a", 1: "b"}, opciones)
    despues = reasignar_por_tema(antes, {2: {7}})
    assert despues["foto_2"].pagina == 1 and despues["foto_2"].disposicion == "base"
    assert set(despues) == {"foto_2", "foto_3"}


def test_sin_citas_o_sin_opciones_quedan_las_mismas():
    opciones = {(0, "a"): (0.9, 900, _foto(1)), (1, "b"): (0.9, 900, _foto(5))}
    antes = _elegidas({0: "a", 1: "b"}, opciones)
    assert reasignar_por_tema(antes, {}) is antes
    assert reasignar_por_tema(antes, {2: set()}) is antes
    assert reasignar_por_tema({"foto_2": _foto(1)}, {2: {3}}) == {"foto_2": _foto(1)}
