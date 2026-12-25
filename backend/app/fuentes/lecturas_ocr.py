"""lecturas_ocr.py — RV3m · Lo que el OCR ya leyó de un PDF se guarda y no se vuelve a leer.

Leer un folleto escaneado es lo más lento de preparar una pieza (~98 de 101 s con CTRL_BROCHURE y 2 núcleos) y el texto
y las fotos usan las mismas páginas. La lectura de cada PDF queda en `lecturas/<dueño>/<sha del PDF>-<versión>.json`:

  · por el hash del archivo: un PDF cambiado se lee de nuevo aunque se llame igual, y el mismo con otro nombre no;
  · con la versión del OCR en la clave: si cambia cómo se lee, las lecturas viejas no se usan;
  · por dueño: eliminar la cuenta la borra (`borrar_de`);
  · se borra junto con su PDF cuando este vence (`olvidar`, desde `nube.vencer_subidas`); `vencer_lecturas` barre lo suelto.

Es solo un atajo: con cualquier falla del almacén, o un archivo dañado, el PDF se lee como siempre.
"""
from __future__ import annotations

import hashlib
import json
import logging
from datetime import datetime, timezone
from functools import lru_cache
from importlib import metadata
from pathlib import Path

from app import config
from app.almacen import Almacen, AlmacenError, crear_almacen
from app.fuentes.ocr_pdf import PaginaLeida

log = logging.getLogger(__name__)
RAIZ = "lecturas/"
_FALLAS = (AlmacenError, OSError, ValueError, TypeError, KeyError)
# Subirla al cambiar cómo se lee una página en `ocr_pdf.py` (modelos, resolución, separación de palabras).
VERSION_OCR = 1


@lru_cache(maxsize=1)
def _version_motor() -> str:
    try:
        return metadata.version("rapidocr")
    except metadata.PackageNotFoundError:
        return ""


def _version() -> str:
    partes = f"{VERSION_OCR}|{config.PDF_OCR_LADO_MAX_PX}|{_version_motor()}"
    return hashlib.sha256(partes.encode("utf-8")).hexdigest()[:10]


def dueno_de_carpeta(carpeta: Path) -> str | None:
    """De quién es una carpeta de fuentes (ver `cuentas.carpeta_fuentes`); None si no es una de la plataforma."""
    carpeta = Path(carpeta)
    if carpeta == config.FUENTES_DIR:
        return "local"
    if carpeta.parent in (config.SUBIDAS_TEMP_DIR, config.FUENTES_DIR / "usuarios"):
        return carpeta.name
    return None


def _pagina_de(dato: dict) -> PaginaLeida:
    """La página guardada; lanza una de `_FALLAS` si el dato no tiene la forma esperada."""
    ancho, alto = dato["ancho"], dato["alto"]
    if type(ancho) is not int or type(alto) is not int or min(ancho, alto) < 1:
        raise ValueError("tamaño de página no válido")
    lineas = []
    for caja, texto in dato["lineas"]:
        if not isinstance(texto, str) or len(caja) != 4:
            raise ValueError("renglón no válido")
        lineas.append((tuple((float(x), float(y)) for x, y in caja), texto))
    return PaginaLeida(ancho, alto, tuple(lineas))


class LecturasOCR:
    """Las páginas ya leídas de un PDF, por su posición (desde 0). Se piden al almacén una sola vez."""

    def __init__(self, dueno: str, datos_pdf: bytes, almacen: Almacen | None = None):
        self._almacen = almacen
        self._clave = f"{RAIZ}{dueno}/{hashlib.sha256(datos_pdf).hexdigest()}-{_version()}.json"
        self._paginas: dict[int, PaginaLeida] | None = None
        self._cambio = False

    def _cargar(self) -> dict[int, PaginaLeida]:
        if self._paginas is None:
            self._paginas = {}
            try:
                self._almacen = self._almacen or crear_almacen()
                if crudo := self._almacen.leer(self._clave):
                    self._paginas = {int(n): _pagina_de(p) for n, p in json.loads(crudo)["paginas"].items()}
            except _FALLAS as exc:
                log.warning("Lectura guardada del PDF: no se pudo usar (%s); se lee de nuevo.", type(exc).__name__)
        return self._paginas

    def obtener(self, n: int) -> PaginaLeida | None:
        return self._cargar().get(n)

    def anotar(self, n: int, pagina: PaginaLeida) -> None:
        self._cargar()[n] = pagina
        self._cambio = True

    def guardar(self) -> None:
        """Escribe lo anotado (nada si no hubo páginas nuevas)."""
        if not self._cambio:
            return
        try:
            datos = {"paginas": {str(n): {
                "ancho": p.ancho, "alto": p.alto,
                "lineas": [[[[float(x), float(y)] for x, y in caja], texto] for caja, texto in p.lineas],
            } for n, p in sorted(self._cargar().items())}}
            self._almacen = self._almacen or crear_almacen()
            self._almacen.guardar(self._clave, json.dumps(datos, ensure_ascii=False).encode("utf-8"), "application/json")
            self._cambio = False
        except _FALLAS as exc:
            log.warning("Lectura del PDF: no se pudo guardar (%s).", type(exc).__name__)


def lecturas_de(carpeta: Path | None, datos_pdf: bytes) -> LecturasOCR | None:
    """La memoria de un PDF de esa carpeta de fuentes; None si la carpeta no es de nadie (pruebas, herramientas)."""
    dueno = dueno_de_carpeta(carpeta) if carpeta is not None else None
    return LecturasOCR(dueno, datos_pdf) if dueno else None


def _borrar(almacen: Almacen, prefijo: str) -> int:
    claves = almacen.listar(prefijo)
    for clave in claves:
        almacen.borrar(clave)
    return len(claves)


def olvidar(dueno: str, datos_pdf: bytes, almacen: Almacen) -> int:
    """Borra lo leído de un PDF que se está por borrar. Lanza AlmacenError si la nube falla."""
    return _borrar(almacen, f"{RAIZ}{dueno}/{hashlib.sha256(datos_pdf).hexdigest()}-")


def borrar_de(dueno: str, almacen: Almacen | None = None) -> int:
    """Todas las lecturas de un usuario (elimina su cuenta). Devuelve cuántas eran."""
    return _borrar(almacen or crear_almacen(), f"{RAIZ}{dueno}/")


def vencer_lecturas(ahora: datetime | None = None, almacen: Almacen | None = None) -> int:
    """Borra las lecturas de hace más de SUBIDAS_DIAS: por si alguna quedó sin su PDF."""
    from app.fuentes.nube import _plazo

    plazo = _plazo()
    if plazo is None:
        return 0
    ahora, borradas = ahora or datetime.now(timezone.utc), 0
    try:
        almacen = almacen or crear_almacen()
        for clave, fecha in almacen.fechas(RAIZ).items():
            if fecha + plazo <= ahora:
                almacen.borrar(clave)
                borradas += 1
    except (AlmacenError, OSError) as exc:
        log.warning("Vencimiento de las lecturas de PDF a medias: %s", exc)
    return borradas
