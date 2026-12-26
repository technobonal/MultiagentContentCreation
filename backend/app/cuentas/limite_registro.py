"""Tope de registros (2026-12-24, antes de publicar): cada cuenta nueva manda un email y Gmail tiene un tope diario.

Dos límites en una ventana móvil de 24 h, sin LLM ni red:
- por conexión (`REGISTRO_MAX_POR_IP`): una misma dirección no crea cuentas en serie;
- en total (`REGISTRO_MAX_DIA`): aunque vengan de muchas direcciones, no se agota el cupo de envío.
Vive en memoria (un solo proceso, como los runs): un reinicio lo vacía. Con réplicas (SD4) pasa a Redis.
"""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable

from starlette.requests import Request

from app import config

VENTANA_SEG = 24 * 3600


class LimiteRegistros:
    def __init__(self, max_por_ip: int, max_dia: int, reloj: Callable[[], float] = time.time):
        self.max_por_ip, self.max_dia, self.reloj = max_por_ip, max_dia, reloj
        self._todos: deque[tuple[float, str]] = deque()

    def _podar(self) -> None:
        limite = self.reloj() - VENTANA_SEG
        while self._todos and self._todos[0][0] <= limite:
            self._todos.popleft()

    def motivo(self, ip: str) -> str | None:
        """Por qué no se puede crear otra cuenta ahora, o None si se puede. 0 = sin ese límite."""
        self._podar()
        if self.max_dia > 0 and len(self._todos) >= self.max_dia:
            return "Por hoy no se pueden crear más cuentas. Prueba mañana o entra con Google."
        if self.max_por_ip > 0 and sum(1 for _, i in self._todos if i == ip) >= self.max_por_ip:
            return "Desde esta conexión ya se crearon varias cuentas hoy. Prueba mañana."
        return None

    def anotar(self, ip: str) -> None:
        self._todos.append((self.reloj(), ip))


def ip_de(request: Request) -> str:
    """La dirección de quien pide. Detrás de un proxy propio (`CONFIAR_PROXY`), la primera de X-Forwarded-For; si no,
    nunca esa cabecera: cualquiera la puede inventar para saltarse el límite."""
    if config.CONFIAR_PROXY:
        reenviada = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if reenviada:
            return reenviada
    return request.client.host if request.client else "desconocida"


LIMITE = LimiteRegistros(config.REGISTRO_MAX_POR_IP, config.REGISTRO_MAX_DIA)
