"""Respaldo del revisor fuera de Groq: los mismos modelos gpt-oss, alojados por Cloudflare Workers AI.

Por qué existe: en el plan gratis de Groq los dos modelos del revisor se quedan sin cupo a la vez y la persona
esperaba hasta 98 s (run_f82cb40e, 2027-01-01). Con este respaldo, si la espera es larga la pregunta va a Cloudflare.
- Es la misma familia que ya usa el revisor (gpt-oss): sigue siendo independiente del redactor (qwen).
- Decisión de Frank (2027-01-01): los textos y fragmentos de la pieza pueden ir a Cloudflare sin pedirlo cada vez.
  Mismas condiciones que el asesor: dirección fija y solo modelos «@cf/» (ver cliente_asesor.py).
- Nunca rompe un run: si falla devuelve None y el cliente espera el cupo de Groq, como antes.
El token y la cuenta nunca se registran. La llamada HTTP se inyecta (`enviar`) para probar sin red.
"""

import logging
from dataclasses import dataclass
from typing import Any

import httpx

from app import config
from app.agentes.cliente_asesor import _CUENTA, PREFIJO_PROPIO, URL_BASE, Enviar, _enviar_httpx

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class RespuestaExterna:
    """Lo que el cliente LLM necesita de una respuesta de Cloudflare."""

    texto: str
    modelo: str
    finish_reason: str | None
    tokens: int | None


def _leer(modelo: str, respuesta: Any) -> RespuestaExterna | None:
    """La respuesta ya leída, o None si llegó vacía, cortada o con otra forma."""
    try:
        eleccion = respuesta["choices"][0]
        texto = eleccion["message"]["content"]
        fin = eleccion.get("finish_reason")
        tokens = (respuesta.get("usage") or {}).get("total_tokens")
    except (KeyError, IndexError, TypeError, AttributeError):
        return None
    if not isinstance(texto, str) or not texto.strip() or fin == "length":
        return None
    return RespuestaExterna(texto, modelo, fin, tokens if isinstance(tokens, int) else None)


class RespaldoCloudflare:
    """Función asíncrona que contesta un pedido del revisor; None = no se pudo."""

    def __init__(
        self, api_key: str | None = None, cuenta: str | None = None, modelos: tuple[str, ...] | None = None,
        enviar: Enviar | None = None, timeout_seg: float | None = None,
    ):
        self._api_key = config.CLOUDFLARE_API_TOKEN if api_key is None else api_key
        self._cuenta = config.CLOUDFLARE_ACCOUNT_ID if cuenta is None else cuenta
        candidatos = config.REVISOR_RESPALDO_MODELOS if modelos is None else modelos
        self.modelos = tuple(m for m in candidatos if m.startswith(PREFIJO_PROPIO))
        self._enviar = enviar or _enviar_httpx
        self.timeout_seg = config.REVISOR_RESPALDO_TIMEOUT_SEG if timeout_seg is None else timeout_seg

    @property
    def disponible(self) -> bool:
        """True si hay clave, una cuenta con su forma exacta y al menos un modelo propio de Cloudflare."""
        return bool(self._api_key and _CUENTA.fullmatch(self._cuenta) and self.modelos)

    async def __call__(
        self, mensajes: list[dict[str, str]], *, max_tokens: int, temperatura: float, json_mode: bool,
    ) -> RespuestaExterna | None:
        """Prueba los modelos en orden y devuelve la primera respuesta entera."""
        if not self.disponible:
            return None
        url = f"{URL_BASE}/{self._cuenta}/ai/v1/chat/completions"
        cabeceras = {"Authorization": f"Bearer {self._api_key}"}
        for modelo in self.modelos:
            cuerpo: dict[str, Any] = {
                "model": modelo, "temperature": temperatura, "max_tokens": max_tokens, "messages": mensajes,
            }
            if "gpt-oss" in modelo and config.NIVEL_RAZONAMIENTO_GPT_OSS:
                cuerpo["reasoning_effort"] = config.NIVEL_RAZONAMIENTO_GPT_OSS
            if json_mode:
                cuerpo["response_format"] = {"type": "json_object"}
            try:
                codigo, respuesta = await self._enviar(url, cabeceras, cuerpo, self.timeout_seg)
            except (httpx.TimeoutException, httpx.TransportError) as exc:
                log.warning("Respaldo del revisor: %s falló (%s)", modelo, type(exc).__name__)
                continue
            leida = _leer(modelo, respuesta) if codigo == 200 else None
            if leida is not None:
                return leida
            log.warning("Respaldo del revisor: %s no dio una respuesta útil (HTTP %s)", modelo, codigo)
        return None
