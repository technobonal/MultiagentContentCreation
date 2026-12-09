"""SD3b · Cupo de carruseles por usuario: cuántos puede crear en las últimas 24 h (ventana móvil).

Ventana móvil y no «día calendario»: no depende de zonas horarias y nadie gasta 5 a las 23:59 y otros 5 a las 00:01.
Cada usuario tiene su objeto `cuentas/uso/<id>.json` con los momentos en que creó carruseles (solo las últimas 24 h).
Se reserva al crear el run y se devuelve si el run no llegó a entrar a la fila.
"""
from __future__ import annotations

import json
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass

from app.almacen import Almacen

PREFIJO_USO = "cuentas/uso/"
VENTANA_SEG = 24 * 3600
_CANDADO = threading.Lock()  # leer → sumar → guardar sin que dos pedidos del mismo usuario se pisen


class CupoAgotado(Exception):
    """Ya usó su cupo de la ventana; `libera` = cuándo vuelve a tener uno (segundos desde 1970)."""

    def __init__(self, cupo: int, libera: float):
        cuantos = "tu carrusel" if cupo == 1 else f"tus {cupo} carruseles"
        super().__init__(f"Usaste {cuantos} de las últimas 24 horas.")
        self.cupo, self.libera = cupo, libera


@dataclass(frozen=True)
class Uso:
    usados: int
    cupo: int  # 0 = sin límite
    libera: float | None  # cuándo se libera el más viejo (None si no usó ninguno)

    def publico(self) -> dict:
        return {"usados": self.usados, "cupo": self.cupo, "libera": self.libera}


class Cupos:
    def __init__(self, almacen: Almacen, cupo: int, reloj: Callable[[], float] = time.time):
        self.almacen, self.cupo, self.reloj = almacen, cupo, reloj

    def _clave(self, usuario_id: str) -> str:
        return f"{PREFIJO_USO}{usuario_id}.json"

    def _momentos(self, usuario_id: str) -> list[float]:
        datos = self.almacen.leer(self._clave(usuario_id))
        desde = self.reloj() - VENTANA_SEG
        return sorted(t for t in (json.loads(datos).get("runs", []) if datos else []) if t > desde)

    def _guardar(self, usuario_id: str, momentos: list[float]) -> None:
        self.almacen.guardar(self._clave(usuario_id), json.dumps({"runs": momentos}).encode(), "application/json")

    def uso(self, usuario_id: str, exento: bool = False) -> Uso:
        momentos = self._momentos(usuario_id)
        cupo = 0 if exento else self.cupo
        return Uso(len(momentos), cupo, momentos[0] + VENTANA_SEG if momentos else None)

    def reservar(self, usuario_id: str, exento: bool = False) -> float:
        """Suma un carrusel y devuelve su momento (para `devolver`). CupoAgotado si ya no le quedan."""
        with _CANDADO:
            momentos = self._momentos(usuario_id)
            if not exento and self.cupo > 0 and len(momentos) >= self.cupo:
                raise CupoAgotado(self.cupo, momentos[0] + VENTANA_SEG)
            ahora = self.reloj()
            self._guardar(usuario_id, [*momentos, ahora])
            return ahora

    def devolver(self, usuario_id: str, momento: float) -> None:
        """Deshace una reserva (el run no llegó a la fila)."""
        with _CANDADO:
            momentos = self._momentos(usuario_id)
            if momento in momentos:
                momentos.remove(momento)
                self._guardar(usuario_id, momentos)


def obtener_cupos() -> Cupos:
    """Los cupos según la configuración (almacén y CUPO_DIARIO del momento: las pruebas los cambian)."""
    from app import config
    from app.almacen import crear_almacen

    return Cupos(crear_almacen(), config.CUPO_DIARIO)


def aplica_cupo() -> bool:
    """Sin cuentas (un solo usuario local) no hay cupo."""
    from app import config

    return bool(config.CUENTAS)


def es_exento(email: str) -> bool:
    from app import config

    return email.casefold() in config.CUPO_EXENTOS
