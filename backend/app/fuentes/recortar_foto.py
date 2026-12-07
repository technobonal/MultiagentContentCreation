"""recortar_foto.py — Elige, por código, el recorte más grande SIN TEXTO de una imagen para un hueco de proporción fija.

No usa modelos: recibe las cajas del texto (las que da el OCR) y busca con una ventana deslizante, de la más grande a
la más chica, una zona de la proporción pedida con casi nada de texto. Sirve para folletos donde el texto va encima de
la foto: el recorte evita las letras en vez de intentar borrarlas. Las figuras con cifras nunca se redibujan ni se
tocan: esto solo recorta.

Las cajas y el resultado van en coordenadas normalizadas (0 a 1), así que no dependen de la resolución.
"""
from __future__ import annotations

import io
from collections.abc import Sequence
from dataclasses import dataclass

Caja = tuple[float, float, float, float]  # x1, y1, x2, y2

CUADRICULA = 240  # celdas del lado mayor en que se divide la imagen para medir el texto
SOLAPE_MAX = 0.0  # fracción de la ventana que puede tapar el texto: con 0,02 quedaban letras sueltas en el borde del recorte
ESCALA_MIN = 0.30  # ancho mínimo de la ventana, como fracción del ancho de la imagen
PASO_ESCALA = 0.05
CONTRASTE_MIN = 20.0  # desviación típica del gris por debajo de la cual el recorte es un fondo liso (medido: 8,7 vs 41 a 69)
MARGEN_TEXTO = 0.012  # el texto se ensancha esta fracción del lado mayor: las letras no tocan el borde del recorte
ALTURA_SUJETO = 0.38  # dónde queda el centro de lo obligatorio dentro del recorte (0,38: en el tercio de arriba)
# F2 · detalle: una celda «tiene detalle» si la desviación de sus grises pasa este umbral (miniatura de 256 px, celdas
# de 8 px). Medido en el brochure: un adorno desenfocado da 0,13 de celdas con detalle; las fotos, 0,33 a 0,65.
LADO_MINIATURA = 256
CELDA_DETALLE = 8
UMBRAL_DETALLE = 12.0
DETALLE_MIN = 0.22  # fracción mínima de celdas con detalle para que un recorte cuente como foto (no adorno ni fondo)


@dataclass(frozen=True)
class Recorte:
    x: float  # esquina superior izquierda, entre 0 y 1
    y: float
    ancho: float  # entre 0 y 1
    alto: float
    solape: float  # fracción de la ventana cubierta por texto (0 = limpia)
    cobertura: float = 1.0  # F2: fracción del detalle de la imagen (el tema) que entra en el recorte; 1.0 sin mapa

    def en_pixeles(self, ancho_img: int, alto_img: int) -> tuple[int, int, int, int]:
        """(izquierda, arriba, derecha, abajo) en píxeles de una imagen de ese tamaño."""
        izq, arr = round(self.x * ancho_img), round(self.y * alto_img)
        der, aba = round((self.x + self.ancho) * ancho_img), round((self.y + self.alto) * alto_img)
        return izq, arr, min(der, ancho_img), min(aba, alto_img)


def mejor_recorte(
    ancho_img: int, alto_img: int, cajas: Sequence[Caja], proporcion: float,
    solape_max: float = SOLAPE_MAX, escala_min: float = ESCALA_MIN, obligatoria: Caja | None = None,
    detalle=None,
) -> Recorte | None:
    """El recorte más grande de `proporcion` (ancho/alto) con a lo sumo `solape_max` de texto, o None si no hay.

    Con `obligatoria` (una cabeza) solo valen los recortes que la abarcan entera: si ninguno puede, devuelve None.
    Entre los de igual tamaño gana el de menos texto; después (F2) el que abarca más del tema según el mapa de
    `detalle` (ver `mapa_de_detalle`); después, el que mejor ubica lo obligatorio; y si empatan, el más alto.
    """
    import numpy as np

    if ancho_img <= 0 or alto_img <= 0 or proporcion <= 0:
        return None
    lado = max(ancho_img, alto_img)
    gw, gh = max(1, round(CUADRICULA * ancho_img / lado)), max(1, round(CUADRICULA * alto_img / lado))
    mascara = np.zeros((gh, gw), dtype=np.int32)
    margen = MARGEN_TEXTO * lado
    for x1, y1, x2, y2 in cajas:
        izq = max(0, int((x1 * ancho_img - margen) / ancho_img * gw))
        der = min(gw, int(np.ceil((x2 * ancho_img + margen) / ancho_img * gw)))
        arr = max(0, int((y1 * alto_img - margen) / alto_img * gh))
        aba = min(gh, int(np.ceil((y2 * alto_img + margen) / alto_img * gh)))
        if der > izq and aba > arr:
            mascara[arr:aba, izq:der] = 1
    # Imagen integral: la suma de texto de cualquier rectángulo en tiempo constante.
    integral = np.zeros((gh + 1, gw + 1), dtype=np.int64)
    integral[1:, 1:] = mascara.cumsum(0).cumsum(1)

    def texto_en(c0: int, f0: int, c1: int, f1: int) -> int:
        return int(integral[f1, c1] - integral[f0, c1] - integral[f1, c0] + integral[f0, c0])

    # F2: cuánto del detalle (el tema de la foto) cae en una ventana, con otra imagen integral.
    energia = None
    if detalle is not None:
        energia = np.asarray(_a_cuadricula(detalle, gw, gh), dtype=float) * (1 - mascara)  # el texto no es tema
        total_energia = float(energia.sum())
        if total_energia > 0:
            ie = np.zeros((gh + 1, gw + 1))
            ie[1:, 1:] = energia.cumsum(0).cumsum(1)
        else:
            energia = None

    def cobertura(c0: int, f0: int, vc: int, vf: int) -> float:
        if energia is None:
            return 1.0
        c1, f1 = c0 + vc, f0 + vf
        return float(ie[f1, c1] - ie[f0, c1] - ie[f1, c0] + ie[f0, c0]) / total_energia

    def contiene(c0: int, f0: int, vc: int, vf: int) -> bool:
        """¿La ventana abarca entera la caja obligatoria (la cabeza de una persona)?"""
        if obligatoria is None:
            return True
        x1, y1, x2, y2 = obligatoria
        return c0 / gw <= x1 + 1 / gw and (c0 + vc) / gw >= x2 - 1 / gw and f0 / gh <= y1 + 1 / gh and (f0 + vf) / gh >= y2 - 1 / gh

    def lejania(c0: int, f0: int, vc: int, vf: int) -> float:
        """Cuánto se aleja lo obligatorio de su lugar ideal: centrado y en el tercio de arriba. Sin obligatoria, cuánto
        se aleja la ventana del centro de la imagen (a igual texto y tema, el centro gana a la esquina)."""
        if obligatoria is None:
            return abs((c0 + vc / 2) / gw - 0.5) + abs((f0 + vf / 2) / gh - 0.5)
        x1, y1, x2, y2 = obligatoria
        return abs((y1 + y2) / 2 - (f0 + ALTURA_SUJETO * vf) / gh) + 0.5 * abs((x1 + x2) / 2 - (c0 + vc / 2) / gw)

    escala = 1.0
    while escala >= escala_min - 1e-9:
        # Ventana de ese ancho (fracción del ancho de la imagen) y la proporción pedida, medida en píxeles reales.
        v_ancho_px = escala * ancho_img
        v_alto_px = v_ancho_px / proporcion
        if v_alto_px <= alto_img:
            vc = max(1, round(v_ancho_px / ancho_img * gw))
            vf = max(1, round(v_alto_px / alto_img * gh))
            mejor: tuple[tuple[float, float, float], int, int] | None = None  # ((solape, -cobertura, lejanía), fila, col)
            for f0 in range(0, gh - vf + 1):
                for c0 in range(0, gw - vc + 1):
                    solape = texto_en(c0, f0, c0 + vc, f0 + vf) / (vc * vf)
                    if solape > solape_max or not contiene(c0, f0, vc, vf):
                        continue
                    nota = (solape, -cobertura(c0, f0, vc, vf), lejania(c0, f0, vc, vf))
                    if mejor is None or nota < mejor[0]:
                        mejor = (nota, f0, c0)
            if mejor is not None:
                (solape, menos_cobertura, _), f0, c0 = mejor
                return Recorte(c0 / gw, f0 / gh, vc / gw, vf / gh, solape, -menos_cobertura)
        escala -= PASO_ESCALA
    return None


def enfocar_en_area(recorte: Recorte, visible: float, tope: float = 0.12) -> Recorte:
    """Reencuadra para un hueco en PUNTA (rombo, hexágono): el clip tapa las esquinas, así que la parte ALTA del
    sujeto (la azotea de una torre, la cabeza de una persona) se pierde si el recorte quedó en el medio de una foto
    vertical. No hace zoom (acercar solo muestra textura de fachada): SUBE el encuadre, dejando su borde superior a
    `tope` del espacio libre vertical, para que la cima entre en el rombo. Mantiene tamaño y proporción; el centro
    horizontal no se toca. `visible` >= 1 marca un hueco rectangular y no cambia nada. Nunca se sale de la imagen."""
    if visible >= 1.0:
        return recorte
    libre = 1.0 - recorte.alto
    if libre <= 0:  # el recorte ya usa todo el alto: no hay hacia dónde subir
        return recorte
    y = min(max(0.0, libre * tope), libre)
    return Recorte(recorte.x, y, recorte.ancho, recorte.alto, recorte.solape)


def recortar_imagen(datos: bytes, recorte: Recorte, ancho_salida: int | None = None) -> bytes:
    """Recorta la imagen (cualquier formato que lea Pillow) y la devuelve como JPEG, a `ancho_salida` px si se pide."""
    from PIL import Image

    imagen = Image.open(io.BytesIO(datos)).convert("RGB")
    pieza = imagen.crop(recorte.en_pixeles(*imagen.size))
    if ancho_salida and pieza.width > ancho_salida:
        pieza = pieza.resize((ancho_salida, round(pieza.height * ancho_salida / pieza.width)))
    salida = io.BytesIO()
    pieza.save(salida, "JPEG", quality=85)
    return salida.getvalue()


def contraste_de(datos: bytes) -> float:
    """Desviación típica de los grises de la imagen (0 a 255): un fondo liso o casi negro da un valor bajo."""
    import numpy as np
    from PIL import Image

    gris = np.asarray(Image.open(io.BytesIO(datos)).convert("L"), dtype=float)
    return float(gris.std())


def tiene_contenido(datos: bytes, minimo: float = CONTRASTE_MIN) -> bool:
    """False si el recorte es casi un fondo liso y no sirve como foto."""
    return contraste_de(datos) >= minimo


# F5b-2 (2026-12-07): una franja de arriba o de abajo casi negra y lisa es un recorte que esquivó un texto y quedó con
# media foto vacía (run_7ca1f749, slide 2: brillo 15 y desvío 15 en el tercio de abajo; las fotos buenas, 64 o más).
# Sobre la plantilla oscura parece una foto cortada. Un cielo claro y parejo NO cuenta: es parte de la foto.
BANDA_OSCURA = 35.0
BANDA_LISA = 25.0


def tiene_banda_vacia(datos: bytes) -> bool:
    """True si el tercio de arriba o el de abajo del recorte es oscuro y liso (un hueco negro, no tema)."""
    import numpy as np
    from PIL import Image

    gris = np.asarray(Image.open(io.BytesIO(datos)).convert("L"), dtype=float)
    tercio = gris.shape[0] // 3
    if tercio == 0:
        return False
    return any(b.mean() < BANDA_OSCURA and b.std() < BANDA_LISA for b in (gris[:tercio], gris[-tercio:]))


def _detalle_por_celda(gris) -> "object":
    """Matriz booleana: qué celdas de CELDA_DETALLE px de una miniatura en gris tienen detalle (no son lisas)."""
    import numpy as np

    filas, columnas = gris.shape[0] // CELDA_DETALLE, gris.shape[1] // CELDA_DETALLE
    if filas == 0 or columnas == 0:
        return np.zeros((1, 1), dtype=bool)
    bloques = gris[: filas * CELDA_DETALLE, : columnas * CELDA_DETALLE].reshape(filas, CELDA_DETALLE, columnas, CELDA_DETALLE)
    return bloques.std(axis=(1, 3)) > UMBRAL_DETALLE


def _miniatura_gris(datos: bytes):
    import numpy as np
    from PIL import Image

    imagen = Image.open(io.BytesIO(datos)).convert("L")
    imagen.thumbnail((LADO_MINIATURA, LADO_MINIATURA))
    return np.asarray(imagen, dtype=float)


def mapa_de_detalle(datos: bytes):
    """F2 · Dónde está el tema de la imagen: celdas con detalle (bordes, texturas) frente a cielo, fondos lisos o
    desenfocados. Sin modelos. Lo usa `mejor_recorte` para preferir el recorte que abarca más tema."""
    return _detalle_por_celda(_miniatura_gris(datos))


def _a_cuadricula(detalle, gw: int, gh: int):
    """Lleva el mapa de detalle (celdas grandes) a la cuadrícula de `mejor_recorte` (vecino más cercano)."""
    import numpy as np

    filas, columnas = detalle.shape
    indice_f = np.minimum((np.arange(gh) * filas) // gh, filas - 1)
    indice_c = np.minimum((np.arange(gw) * columnas) // gw, columnas - 1)
    return detalle[np.ix_(indice_f, indice_c)]


def fraccion_con_detalle(datos: bytes) -> float:
    """Fracción de celdas con detalle de una imagen (0 a 1)."""
    return float(mapa_de_detalle(datos).mean())


def tiene_detalle(datos: bytes, minimo: float = DETALLE_MIN) -> bool:
    """F2 · False si el recorte es un adorno o un fondo desenfocado (pocas zonas con detalle): no sirve como foto."""
    return fraccion_con_detalle(datos) >= minimo


AREA_TEXTURA = 0.8  # F2: si el tema ocupa al menos esto de la imagen, es una textura pareja: no hay «tema» que cortar
RECORTE_ZONA = 0.04  # se ignora este 4 % del detalle en cada borde (ruido suelto) al medir dónde está el tema


def zona_del_tema(detalle) -> Caja | None:
    """F2 · Caja normalizada donde se concentra el detalle (el tema), o None si la imagen no tiene detalle."""
    import numpy as np

    total = float(detalle.sum())
    if total == 0:
        return None

    def tramo(perfil):
        acumulado = np.cumsum(perfil) / total
        desde = int(np.searchsorted(acumulado, RECORTE_ZONA))
        hasta = int(np.searchsorted(acumulado, 1 - RECORTE_ZONA))
        return desde / len(perfil), (hasta + 1) / len(perfil)

    x1, x2 = tramo(detalle.sum(axis=0))
    y1, y2 = tramo(detalle.sum(axis=1))
    return (x1, y1, min(1.0, x2), min(1.0, y2))


def es_textura(detalle) -> bool:
    """True si el detalle está repartido por toda la imagen (un interior lleno, un patrón): cualquier recorte sirve."""
    zona = zona_del_tema(detalle)
    return zona is None or (zona[2] - zona[0]) * (zona[3] - zona[1]) >= AREA_TEXTURA
