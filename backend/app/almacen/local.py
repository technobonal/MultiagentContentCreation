"""local.py — Almacén en una carpeta del disco: cada clave es un archivo. Escritura atómica (archivo temporal y
reemplazo), así un corte a mitad nunca deja un objeto a medias."""
from __future__ import annotations

import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from app.almacen import AlmacenError, Objeto, validar_clave


class AlmacenLocal:
    def __init__(self, raiz: Path | str):
        self.raiz = Path(raiz)

    def _ruta(self, clave: str) -> Path:
        return self.raiz.joinpath(*validar_clave(clave).split("/"))

    def guardar(self, clave: str, datos: bytes, tipo: str = "application/octet-stream") -> None:
        ruta = self._ruta(clave)
        try:
            ruta.parent.mkdir(parents=True, exist_ok=True)
            fd, temporal = tempfile.mkstemp(dir=ruta.parent, prefix=".tmp-")
            try:
                with os.fdopen(fd, "wb") as archivo:
                    archivo.write(datos)
                os.replace(temporal, ruta)
            except BaseException:
                Path(temporal).unlink(missing_ok=True)
                raise
        except OSError as exc:
            raise AlmacenError(f"No se pudo guardar {clave}: {exc.strerror or exc}") from exc

    def leer(self, clave: str) -> bytes | None:
        ruta = self._ruta(clave)
        try:
            return ruta.read_bytes()
        except FileNotFoundError:
            return None
        except OSError as exc:
            raise AlmacenError(f"No se pudo leer {clave}: {exc.strerror or exc}") from exc

    def listar(self, prefijo: str) -> list[str]:
        if not self.raiz.is_dir():
            return []
        claves = (
            p.relative_to(self.raiz).as_posix()
            for p in self.raiz.rglob("*")
            if p.is_file() and not p.name.startswith(".tmp-")
        )
        return sorted(c for c in claves if c.startswith(prefijo))

    def fechas(self, prefijo: str) -> dict[str, datetime]:
        return {c: datetime.fromtimestamp(self._ruta(c).stat().st_mtime, timezone.utc) for c in self.listar(prefijo)}

    def inventario(self) -> tuple[list[Objeto], dict[str, int]]:
        objetos = [Objeto(c, self._ruta(c).stat().st_size, f) for c, f in self.fechas("").items()]
        return objetos, {"bytes": 0, "archivos": 0}

    def borrar(self, clave: str) -> None:
        try:
            self._ruta(clave).unlink(missing_ok=True)
        except OSError as exc:
            raise AlmacenError(f"No se pudo borrar {clave}: {exc.strerror or exc}") from exc
