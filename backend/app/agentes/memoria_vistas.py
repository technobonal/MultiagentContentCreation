"""memoria_vistas.py — El crítico visual recuerda las fotos que ya describió.

Describir una foto es una llamada a un modelo de Cloudflare que ve imágenes, y es lo más lento del run (unos 50 s con
8 fotos). Quien usa el mismo folleto varias veces hacía describir las mismas fotos cada vez. Acá se guarda la
descripción de cada foto por el hash de sus bytes, en `vistas/<dueño>/<sha>-<prompt>.json`:

  · por dueño: cada uno ve solo lo suyo, y eliminar la cuenta lo borra (`borrar_de`);
  · con el hash del prompt de describir en la clave: si cambian las reglas, las descripciones viejas no se usan;
  · vence como las fuentes y fotos (`SUBIDAS_DIAS`, `vencer_vistas`): es texto sacado de lo que subió la persona.

Es solo un atajo: cualquier falla del almacén se registra y el crítico describe la foto como siempre.
"""
from __future__ import annotations

import hashlib
import json
import logging
import re
from datetime import datetime, timezone

from app.agentes.comun import cargar_prompt
from app.almacen import Almacen, AlmacenError, crear_almacen

log = logging.getLogger(__name__)
RAIZ = "vistas/"
_SHA = re.compile(r"[0-9a-f]{64}")


def _version_prompt() -> str:
    return hashlib.sha256(cargar_prompt("critico_describir").encode("utf-8")).hexdigest()[:10]


class MemoriaVistas:
    """Las descripciones ya hechas de un dueño. Sin dueño (o con un sha raro) no recuerda nada."""

    def __init__(self, almacen: Almacen, dueno: str | None):
        self._almacen, self._dueno, self._version = almacen, dueno, _version_prompt()
        self.recordadas = 0  # cuántas fotos se sacaron de la memoria en este run

    def _clave(self, sha: str) -> str | None:
        if not self._dueno or not _SHA.fullmatch(sha):
            return None
        return f"{RAIZ}{self._dueno}/{sha}-{self._version}.json"

    def leer(self, sha: str) -> tuple[str, bool] | None:
        """(descripción, útil) si ya se describió esta foto con las reglas de hoy."""
        clave = self._clave(sha)
        if clave is None:
            return None
        try:
            crudo = self._almacen.leer(clave)
            dato = json.loads(crudo) if crudo else None
        except (AlmacenError, OSError, ValueError) as exc:
            log.warning("Memoria de fotos: no se pudo leer %s: %s", sha[:12], exc)
            return None
        if not isinstance(dato, dict) or not isinstance(dato.get("descripcion"), str) or not dato["descripcion"]:
            return None
        self.recordadas += 1
        return dato["descripcion"], dato.get("util") is not False

    def guardar(self, sha: str, descripcion: str, util: bool) -> None:
        clave = self._clave(sha)
        if clave is None:
            return
        datos = json.dumps({"descripcion": descripcion, "util": util}, ensure_ascii=False).encode("utf-8")
        try:
            self._almacen.guardar(clave, datos, "application/json")
        except (AlmacenError, OSError) as exc:
            log.warning("Memoria de fotos: no se pudo guardar %s: %s", sha[:12], exc)


def borrar_de(dueno: str, almacen: Almacen | None = None) -> int:
    """Todas las descripciones de un usuario (elimina su cuenta). Devuelve cuántas eran."""
    almacen = almacen or crear_almacen()
    claves = almacen.listar(f"{RAIZ}{dueno}/")
    for clave in claves:
        almacen.borrar(clave)
    return len(claves)


def vencer_vistas(ahora: datetime | None = None, almacen: Almacen | None = None) -> int:
    """Borra las descripciones guardadas hace más de SUBIDAS_DIAS (el mismo plazo que las fotos de donde salen)."""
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
        log.warning("Vencimiento de la memoria de fotos a medias: %s", exc)
    if borradas:
        log.info("Descripciones de fotos vencidas borradas: %s", borradas)
    return borradas
