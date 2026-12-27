"""orden_lectura.py — PDF1 · De los trozos sueltos que devuelve el OCR a párrafos en orden de lectura.

Antes se unía todo lo que estaba a la misma altura, y un folleto quedaba mezclado: «268 BUILDING CONFIGURATION» eran
dos columnas, y los nombres de un mapa salían como una frase. Aquí se mira la página como la ve una persona:

  1. los renglones pegados y alineados forman un bloque (un título de cuatro renglones se lee entero);
  2. una cifra grande va con su rótulo, esté debajo («268» / «UNITS») o al lado («15 MIN» | «TO GLOBAL VILLAGE»);
  3. las filas de una tabla se leen fila por fila;
  4. los rótulos de un mapa (muchos, cortos y sin alinear con nada) se descartan;
  5. las columnas se leen una entera y después la otra.

Todo es geometría: no hay modelo, y ninguna letra se cambia. Las medidas son relativas a la altura del renglón, así
que no dependen de la resolución. Con la lectura guardada (`lecturas_ocr`) el PDF no se vuelve a leer.
"""
from __future__ import annotations

import re
from collections.abc import Sequence
from dataclasses import dataclass, field
from statistics import median

Caja = Sequence[Sequence[float]]

_CIFRA = re.compile(r"[\d.,%+$€£~-]*\d[\d.,%+$€£~-]*(?:\s?[A-Za-z]{1,4}\.?)?")  # «268», «15 MIN», «20MIN», «35%»
_VINETA = re.compile(r"(?:[•·▪●○■*–—-]|\d{1,2}[.)]|[a-z]\))\s?\S")
_GUION_DE_CORTE = re.compile(r"([^\W\d_])-\n(?=[a-záéíóúüñàâãêôõç])")
_FIN_FRASE = re.compile(r"[.!?…:]$")

# Un mapa: al menos estos rótulos sueltos. Con menos puede ser un diseño libre, y ahí no se tira nada.
MIN_ROTULOS_MAPA = 8
MAX_PALABRAS_ROTULO = 5
MAX_PARTE_MAPA = 0.6  # si casi toda la página son rótulos, la página ES el esquema y se deja entera
MIN_FILAS_TABLA = 3
MAX_HUECO_EN_FILA = 15  # en alturas de renglón


@dataclass
class Bloque:
    """Uno o más renglones que se leen juntos. `alto` es la altura mediana de sus renglones."""

    x1: float
    y1: float
    x2: float
    y2: float
    alto: float
    renglones: list[str] = field(default_factory=list)

    @property
    def texto(self) -> str:
        """Los renglones seguidos; una palabra cortada al final del renglón vuelve a ser una («pro-» / «tección»)."""
        return _GUION_DE_CORTE.sub(r"\1", "\n".join(self.renglones)).replace("\n", " ")

    @property
    def palabras(self) -> int:
        return len(self.texto.split())

    @property
    def cy(self) -> float:
        return (self.y1 + self.y2) / 2

    @property
    def cx(self) -> float:
        return (self.x1 + self.x2) / 2


def _unir(bloques: Sequence[Bloque], en_un_renglon: bool = False) -> Bloque:
    renglones = [r for b in bloques for r in b.renglones]
    return Bloque(
        min(b.x1 for b in bloques), min(b.y1 for b in bloques), max(b.x2 for b in bloques), max(b.y2 for b in bloques),
        median(b.alto for b in bloques), [" ".join(renglones)] if en_un_renglon else renglones)


def _se_cruzan_x(a: Bloque, b: Bloque) -> bool:
    return min(a.x2, b.x2) > max(a.x1, b.x1)


def _se_cruzan_y(a: Bloque, b: Bloque) -> bool:
    return min(a.y2, b.y2) > max(a.y1, b.y1)


def _es_cifra(b: Bloque) -> bool:
    return _CIFRA.fullmatch(b.texto) is not None


def _renglones(lineas: Sequence[tuple[Caja, str]]) -> list[Bloque]:
    """Cada trozo del OCR como bloque, uniendo los que son el mismo renglón cortado (muy cerca y de igual altura)."""
    items = []
    for caja, texto in lineas:
        if texto := " ".join(texto.split()):
            xs, ys = [p[0] for p in caja], [p[1] for p in caja]
            items.append(Bloque(min(xs), min(ys), max(xs), max(ys), max(ys) - min(ys), [texto]))
    items.sort(key=lambda b: (b.x1, b.y1))
    salida: list[Bloque] = []
    for b in items:
        for i, a in enumerate(salida):
            alto = min(a.alto, b.alto)
            mismo = abs(a.cy - b.cy) <= 0.35 * alto and max(a.alto, b.alto) <= 1.5 * alto
            # «15» grande y «MIN» chiquito al lado, dentro de su altura: es una sola cifra.
            unidad = (_es_cifra(a) and not re.search(r"[A-Za-z]", a.texto) and a.y1 <= b.cy <= a.y2
                      and re.fullmatch(r"[A-Za-z%]{1,4}\.?", b.texto) is not None)
            if (mismo and -0.5 * alto <= b.x1 - a.x2 <= 0.9 * alto) or (unidad and b.x1 - a.x2 <= 0.5 * a.alto):
                salida[i] = _unir([a, b], en_un_renglon=True)
                if unidad:
                    salida[i].alto = a.alto
                break
        else:
            salida.append(b)
    return salida


def _filas(bloques: Sequence[Bloque]) -> list[list[Bloque]]:
    """Agrupa por altura, de arriba abajo; cada fila, de izquierda a derecha."""
    filas: list[list[Bloque]] = []
    for b in sorted(bloques, key=lambda b: b.cy):
        if filas and abs(b.cy - filas[-1][-1].cy) <= 0.5 * min(b.alto, filas[-1][-1].alto):
            filas[-1].append(b)
        else:
            filas.append([b])
    return [sorted(f, key=lambda b: b.x1) for f in filas]


def _sacar_tablas(renglones: list[Bloque]) -> tuple[list[list[Bloque]], list[Bloque]]:
    """(tablas, lo demás). Una tabla son 3 filas seguidas o más cuyas celdas caen en las mismas columnas. Dos columnas
    de texto corrido también se alinean: solo es tabla si alguna columna es de cifras o las filas están separadas."""
    filas = _filas(renglones)
    tablas: list[list[Bloque]] = []
    usados: set[int] = set()

    def calza(columnas: list[Bloque], fila: list[Bloque]) -> list[tuple[int, Bloque]] | None:
        """Las celdas de `fila` con su columna, o None si alguna columna recibe dos o hay menos de dos."""
        pares = []
        for celda in fila:
            donde = [i for i, c in enumerate(columnas) if _se_cruzan_x(c, celda)]
            if len(donde) > 1:
                return None
            if donde:
                pares.append((donde[0], celda))
        if len(pares) < 2 or len({i for i, _ in pares}) != len(pares):
            return None
        return pares

    i = 0
    while i < len(filas):
        columnas = list(filas[i])
        elegidas = [list(enumerate(columnas))]
        if len(columnas) >= 2:
            for fila in filas[i + 1:]:
                pares = calza(columnas, fila)
                hueco = min(c.y1 for c in fila) - max(c.y2 for _, c in elegidas[-1])
                if pares is None or hueco > 3 * median(c.alto for c in fila):
                    break
                elegidas.append(pares)
                for n, celda in pares:
                    columnas[n] = _unir([columnas[n], celda])
        if len(elegidas) >= MIN_FILAS_TABLA and _parece_tabla(elegidas):
            tablas.append([_unir([c for _, c in fila], en_un_renglon=True) for fila in elegidas])
            usados |= {id(c) for fila in elegidas for _, c in fila}
            i += len(elegidas)
        else:
            i += 1
    return tablas, [b for b in renglones if id(b) not in usados]


def _parece_tabla(filas: list[list[tuple[int, Bloque]]]) -> bool:
    por_columna: dict[int, list[Bloque]] = {}
    for fila in filas:
        for n, celda in fila:
            por_columna.setdefault(n, []).append(celda)
    if any(sum(any(ch.isdigit() for ch in c.texto) and c.palabras <= 4 for c in celdas) * 2 > len(celdas)
           for celdas in por_columna.values() if len(celdas) >= 2):
        return True
    huecos = [min(c.y1 for _, c in b) - max(c.y2 for _, c in a) for a, b in zip(filas, filas[1:])]
    return median(huecos) > 0.9 * median(c.alto for fila in filas for _, c in fila)


def _sigue(a: Bloque, b: Bloque, ultimo: Bloque) -> bool:
    """`b` es el renglón que sigue a `ultimo` (el último de `a`)."""
    if not _se_cruzan_x(ultimo, b) or b.cy <= ultimo.cy or _VINETA.match(b.texto):
        return False
    # Una cifra grande abre su propio bloque: «15 MIN» no sigue a «20 MIN» ni al texto chico de arriba.
    if _es_cifra(b) and (_es_cifra(ultimo) or b.alto > 1.5 * ultimo.alto):
        return False
    chico, grande = sorted((ultimo.alto, b.alto))
    hueco = b.y1 - ultimo.y2
    alineados = (abs(a.x1 - b.x1) <= 0.8 * chico or abs(ultimo.cx - b.cx) <= 0.8 * chico
                 or abs(ultimo.x2 - b.x2) <= 0.5 * chico)
    if grande <= 1.5 * chico:
        return alineados and hueco <= 0.6 * chico
    # Título con tamaños mezclados («YOU CAN'T» / «CONTROL»): solo si están pegados y son renglones cortos.
    return (alineados or abs(a.x1 - b.x1) <= 0.3 * grande) and hueco <= 0.35 * chico and max(
        ultimo.palabras, b.palabras) <= 4 and not _FIN_FRASE.search(ultimo.texto)


def _parrafos(renglones: list[Bloque]) -> list[Bloque]:
    """Une los renglones seguidos en párrafos. Cada renglón sigue como mucho a un bloque: el más cercano."""
    abiertos: list[tuple[Bloque, Bloque]] = []  # (bloque, su último renglón)
    for b in sorted(renglones, key=lambda b: (b.y1, b.x1)):
        candidatos = [i for i, (a, ultimo) in enumerate(abiertos) if _sigue(a, b, ultimo)]
        if candidatos:
            i = min(candidatos, key=lambda i: b.y1 - abiertos[i][1].y2)
            abiertos[i] = (_unir([abiertos[i][0], b]), b)
        else:
            abiertos.append((b, b))
    return [a for a, _ in abiertos]


def _cifras_con_rotulo(bloques: list[Bloque]) -> list[Bloque]:
    """Une una cifra grande con el texto de su derecha, si no tiene ya uno debajo (eso lo hizo `_parrafos`)."""
    salida = list(bloques)
    for cifra in [b for b in bloques if _es_cifra(b)]:
        vecinos = [b for b in salida if b is not cifra and not _es_cifra(b) and 1.5 * b.alto <= cifra.alto
                   and _se_cruzan_y(cifra, b) and 0 <= b.x1 - cifra.x2 <= cifra.alto]
        if vecinos:
            rotulo = min(vecinos, key=lambda b: b.x1)
            salida = [b for b in salida if b is not cifra and b is not rotulo] + [_unir([cifra, rotulo])]
    return salida


def _sin_mapa(bloques: list[Bloque]) -> list[Bloque]:
    """Quita los rótulos de un mapa: muchos textos cortos que no se alinean con ningún otro, y lo corto que quede
    entre ellos. Una lista o unas tarjetas también son textos cortos, pero comparten el borde izquierdo."""
    def corto(b: Bloque) -> bool:
        return b.palabras <= MAX_PALABRAS_ROTULO and not _FIN_FRASE.search(b.texto)

    def suelto(b: Bloque) -> bool:
        return corto(b) and not any(o is not b and abs(o.x1 - b.x1) <= 0.5 * min(o.alto, b.alto) for o in bloques)

    sueltos = [b for b in bloques if suelto(b)]
    if len(sueltos) < MIN_ROTULOS_MAPA:
        return bloques
    # La zona sale del grueso de los rótulos: un logo suelto en una esquina no la estira.
    centro, alto = median(b.cy for b in sueltos), median(b.alto for b in sueltos)
    cerca = [b for b in sueltos if abs(b.cy - centro) <= 20 * alto]
    x1, y1 = min(b.x1 for b in cerca), min(b.y1 for b in cerca)
    x2, y2 = max(b.x2 for b in cerca), max(b.y2 for b in cerca)
    mapa = {id(b) for b in bloques if corto(b) and x1 <= b.cx <= x2 and y1 <= b.cy <= y2}
    quitadas = sum(b.palabras for b in bloques if id(b) in mapa)
    if len(cerca) < MIN_ROTULOS_MAPA or quitadas > MAX_PARTE_MAPA * sum(b.palabras for b in bloques):
        return bloques
    return [b for b in bloques if id(b) not in mapa]


def _cortes(bloques: list[Bloque], eje: str) -> list[tuple[float, list[Bloque], list[Bloque]]]:
    """Franjas vacías que cruzan todo el grupo: (ancho de la franja, lo de antes, lo de después)."""
    ini, fin = ("x1", "x2") if eje == "x" else ("y1", "y2")
    orden = sorted(bloques, key=lambda b: getattr(b, ini))
    salida, tope = [], getattr(orden[0], fin)
    for i, b in enumerate(orden[1:], start=1):
        if getattr(b, ini) >= tope:
            salida.append((getattr(b, ini) - tope, orden[:i], orden[i:]))
        tope = max(tope, getattr(b, fin))
    return salida


def _columnas(bloques: list[Bloque]) -> tuple[list[Bloque], list[Bloque]] | None:
    """Parte el grupo en dos columnas, si las dos tienen más de un renglón."""
    if len(bloques) < 2:
        return None
    minimo = 0.8 * median(b.alto for b in bloques)
    validos = [c for c in _cortes(bloques, "x")
               if c[0] >= minimo and all(sum(len(b.renglones) for b in lado) >= 2 for lado in c[1:])]
    return max(validos, key=lambda c: c[0])[1:] if validos else None


def _ordenar(bloques: list[Bloque]) -> list[Bloque]:
    """Primero columnas; si no hay, se corta en horizontal donde deje la zona de columnas más grande."""
    if len(bloques) < 2:
        return list(bloques)
    # Todo en una misma línea («Fecha» … «12/3»): se lee seguido, salvo que estén en puntas opuestas de la página.
    fila = sorted(bloques, key=lambda b: b.x1)
    if all(len(b.renglones) == 1 for b in fila) and len(_filas(fila)) == 1 and all(
            b.x1 - a.x2 <= MAX_HUECO_EN_FILA * min(a.alto, b.alto) for a, b in zip(fila, fila[1:])):
        return [_unir(fila, en_un_renglon=True)]
    if lados := _columnas(bloques):
        return _ordenar(lados[0]) + _ordenar(lados[1])
    if cortes := _cortes(bloques, "y"):
        def valor(corte: tuple[float, list[Bloque], list[Bloque]]) -> tuple[int, float]:
            return max((len(lado) for lado in corte[1:] if _columnas(lado)), default=0), corte[0]

        _, arriba, abajo = max(cortes, key=valor)
        return _ordenar(arriba) + _ordenar(abajo)
    return sorted(bloques, key=lambda b: (b.x1, b.y1) if _cortes(bloques, "x") else (b.y1, b.x1))


def ordenar_en_parrafos(lineas: Sequence[tuple[Caja, str]]) -> list[str]:
    """El texto de una página leída con OCR: una cadena por párrafo, fila de tabla o rótulo, en orden de lectura."""
    renglones = _renglones(lineas)
    if not renglones:
        return []
    tablas, resto = _sacar_tablas(renglones)
    bloques = _sin_mapa(_cifras_con_rotulo(_parrafos(resto)))
    # Cada tabla viaja como un solo bloque para que las columnas no la partan, y al final vuelve a ser filas.
    de_tabla = [_unir(t) for t in tablas]
    ids = {id(t) for t in de_tabla}
    salida: list[str] = []
    for b in _ordenar(bloques + de_tabla):
        salida += b.renglones if id(b) in ids else [b.texto]
    return salida
