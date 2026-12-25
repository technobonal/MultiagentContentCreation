"""ocr_pdf.py — OCR de las páginas de un PDF escaneado (sin capa de texto), con rapidocr local.

El motor se importa y se crea la primera vez que hace falta (cargarlo tarda y casi nunca se usa) y se puede
reemplazar en los tests: un «motor» es una función que recibe una imagen (numpy RGB) y devuelve una lista de
`(caja, texto)`, donde la caja son 4 puntos `(x, y)`. El orden de lectura se arma aquí, en código.
"""
from __future__ import annotations

import logging
import re
from collections.abc import Callable, Sequence
from dataclasses import dataclass
from difflib import SequenceMatcher
from statistics import median
from typing import TYPE_CHECKING

from app import config

if TYPE_CHECKING:
    from app.fuentes.lecturas_ocr import LecturasOCR

Caja = Sequence[Sequence[float]]
Motor = Callable[[object], list[tuple[Caja, str]]]

log = logging.getLogger(__name__)

_motor_por_defecto: Motor | None = None
# RV3m · Si falta el modelo latino la lectura sirve para este run, pero no se guarda: quedaría con palabras pegadas.
_lectura_completa = True

# RV3e · El modelo principal lee mejor las letras pero pega palabras, casi siempre en mayúsculas («A HOMESHOULD»). Un
# renglón sospechoso (una palabra en mayúsculas de 6 letras o más, o una mayúscula después de minúscula) se relee con
# el modelo latino, que separa bien, y de esa lectura se toman SOLO los espacios.
_SOSPECHOSO = re.compile(r"[A-ZÀ-ÖØ-Þ]{6,}|[a-zß-öø-ÿ][A-ZÀ-ÖØ-Þ]")
_PARECIDO_MINIMO = 0.8


def separar_palabras(texto: str, guia: str) -> str:
    """`texto` con los espacios que `guia` (otra lectura del mismo renglón) tiene y a él le faltan. Nunca cambia letras
    ni quita espacios, y no toca nada si las dos lecturas no se parecen."""
    letras, letras_guia = "".join(texto.split()), "".join(guia.split())
    parecido = SequenceMatcher(None, letras, letras_guia, autojunk=False)
    if not letras or parecido.ratio() < _PARECIDO_MINIMO:
        return texto

    def cortes(t: str) -> set[int]:
        """Posiciones (contando solo letras) delante de las que hay un espacio."""
        salida, n = set(), 0
        for palabra in t.split()[:-1]:
            n += len(palabra)
            salida.add(n)
        return salida

    nuevos = cortes(texto)
    en_guia = cortes(guia)
    for a, b, largo in parecido.get_matching_blocks():
        # Solo dentro de un tramo igual: la letra de antes y la de después del espacio coinciden en las dos lecturas.
        # Entre dos signos o cifras no se separa («1,250» sigue entero).
        nuevos |= {a + k for k in range(1, largo) if b + k in en_guia
                   and (letras[a + k - 1].isalpha() or letras[a + k].isalpha())}
    bordes = [0, *sorted(nuevos), len(letras)]
    return " ".join(letras[i:j] for i, j in zip(bordes, bordes[1:]))


def _crear_motor() -> Motor:
    """Motor de rapidocr. Lanza ImportError si no está instalado."""
    from rapidocr import RapidOCR

    ocr = RapidOCR()
    releer = _crear_relector()

    def motor(imagen: object) -> list[tuple[Caja, str]]:
        r = ocr(imagen)
        if r is None or r.txts is None or r.boxes is None:
            return []
        return [(caja, separar_palabras(texto, releer(imagen, caja)) if _SOSPECHOSO.search(texto) else texto)
                for caja, texto in zip(r.boxes, r.txts)]

    return motor


def _crear_relector() -> Callable[[object, Caja], str]:
    """Lee un solo renglón con el modelo latino. Se carga con el primer renglón sospechoso (la primera vez se descarga,
    8 MB); si no se puede, devuelve "" y el texto queda como lo leyó el modelo principal."""
    ocr = None
    disponible = True

    def releer(imagen: object, caja: Caja) -> str:
        global _lectura_completa
        nonlocal ocr, disponible
        if not disponible:
            return ""
        try:
            if ocr is None:
                from rapidocr import LangRec, ModelType, OCRVersion, RapidOCR

                ocr = RapidOCR(params={"Rec.lang_type": LangRec.LATIN, "Rec.ocr_version": OCRVersion.PPOCRV5,
                                       "Rec.model_type": ModelType.MOBILE})
            xs, ys = [p[0] for p in caja], [p[1] for p in caja]
            recorte = imagen[max(0, int(min(ys))):int(max(ys)) + 1, max(0, int(min(xs))):int(max(xs)) + 1]  # type: ignore[index]
            r = ocr(recorte, use_det=False, use_cls=False, use_rec=True)
            return " ".join(r.txts or ()) if r is not None else ""
        except Exception as exc:  # noqa: BLE001 - sin la segunda lectura, el OCR sigue como antes
            disponible = _lectura_completa = False
            log.warning("No se pudo usar el modelo latino del OCR (%s): puede haber palabras pegadas.", type(exc).__name__)
            return ""

    return releer


def motor_por_defecto() -> Motor:
    global _motor_por_defecto
    if _motor_por_defecto is None:
        _motor_por_defecto = _crear_motor()
    return _motor_por_defecto


def ordenar_en_filas(lineas: list[tuple[Caja, str]]) -> list[str]:
    """Une los trozos que el OCR devuelve sueltos en filas de lectura: de arriba abajo y, en cada fila, de izquierda a derecha.

    Dos trozos van en la misma fila si sus centros verticales difieren menos de 0,6 veces la altura mediana de las cajas.
    """
    items = []
    for caja, texto in lineas:
        texto = " ".join(texto.split())
        if not texto:
            continue
        ys = [p[1] for p in caja]
        xs = [p[0] for p in caja]
        items.append(((min(ys) + max(ys)) / 2, min(xs), max(ys) - min(ys), texto))
    if not items:
        return []
    tolerancia = 0.6 * median(i[2] for i in items)
    items.sort(key=lambda i: i[0])
    filas: list[list[tuple[float, float, float, str]]] = [[items[0]]]
    for it in items[1:]:
        if it[0] - filas[-1][-1][0] <= tolerancia:
            filas[-1].append(it)
        else:
            filas.append([it])
    return [" ".join(i[3] for i in sorted(fila, key=lambda i: i[1])) for fila in filas]


@dataclass(frozen=True)
class PaginaLeida:
    """Resultado crudo del OCR de una página: tamaño de la imagen leída y cada trozo de texto con su caja (en píxeles)."""
    ancho: int
    alto: int
    lineas: tuple[tuple[Caja, str], ...]

    def cajas_normalizadas(self) -> list[tuple[float, float, float, float]]:
        """Cajas de texto como (x1, y1, x2, y2) entre 0 y 1: no dependen de la resolución a la que se leyó."""
        cajas = []
        for caja, texto in self.lineas:
            if not texto.strip():
                continue
            xs = [p[0] for p in caja]
            ys = [p[1] for p in caja]
            cajas.append((min(xs) / self.ancho, min(ys) / self.alto, max(xs) / self.ancho, max(ys) / self.alto))
        return cajas


# OCR ya hecho, por huella de la página renderizada (solo con el motor por defecto). El cargador y la elección de
# fotos leen las MISMAS páginas: sin esto el PDF pasaba dos veces por OCR (~15 s más por run).
_CACHE_OCR: dict[str, PaginaLeida] = {}
_CACHE_OCR_MAX = 64


def leer_paginas(doc: object, motor: Motor | None = None, lecturas: LecturasOCR | None = None) -> list[PaginaLeida]:
    """Lee con OCR cada página de un documento PyMuPDF abierto, conservando las cajas del texto.

    `lecturas` (RV3m): lo ya leído de este PDF en otro momento; esas páginas ni se dibujan, y las nuevas se guardan."""
    if motor is not None or lecturas is None:  # un motor inyectado (pruebas) siempre se llama
        return [_leer_pagina(pagina, motor) for pagina in doc]  # type: ignore[attr-defined]
    paginas: list[PaginaLeida] = []
    try:
        for n in range(doc.page_count):  # type: ignore[attr-defined]
            leida = lecturas.obtener(n)
            if leida is None:
                leida = _leer_pagina(doc[n], None)  # type: ignore[index]
                if _lectura_completa:
                    lecturas.anotar(n, leida)
            paginas.append(leida)
    finally:  # si se corta a la mitad, lo leído hasta ahí sirve la próxima vez
        lecturas.guardar()
    return paginas


def _leer_pagina(pagina: object, motor: Motor | None) -> PaginaLeida:
    import hashlib

    import numpy as np
    import pymupdf

    cachear = motor is None
    ancho, alto = pagina.rect.width, pagina.rect.height  # type: ignore[attr-defined]
    # 150 ppp como mucho, y el lado mayor nunca pasa de PDF_OCR_LADO_MAX_PX (las páginas grandes tardan mucho).
    zoom = min(150 / 72, config.PDF_OCR_LADO_MAX_PX / max(ancho, alto, 1))
    pix = pagina.get_pixmap(matrix=pymupdf.Matrix(zoom, zoom), colorspace=pymupdf.csRGB)  # type: ignore[attr-defined]
    clave = hashlib.sha256(pix.samples).hexdigest() + f":{pix.width}x{pix.height}" if cachear else ""
    if clave in _CACHE_OCR:
        return _CACHE_OCR[clave]
    imagen = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, 3)
    leida = PaginaLeida(pix.width, pix.height, tuple((motor or motor_por_defecto())(imagen)))
    if cachear:
        if len(_CACHE_OCR) >= _CACHE_OCR_MAX:
            _CACHE_OCR.pop(next(iter(_CACHE_OCR)))  # sale la más vieja
        _CACHE_OCR[clave] = leida
    return leida


def ocr_de_paginas(doc: object, motor: Motor | None = None, lecturas: LecturasOCR | None = None) -> list[list[str]]:
    """Lee con OCR cada página de un documento PyMuPDF abierto: una lista de filas de texto por página."""
    return [ordenar_en_filas(list(p.lineas)) for p in leer_paginas(doc, motor, lecturas)]
