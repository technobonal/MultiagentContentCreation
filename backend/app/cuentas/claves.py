"""SD1 · Contraseñas con `hashlib.scrypt` (biblioteca estándar: sin dependencias nuevas).

El hash guarda sus parámetros y su sal: `scrypt$n$r$p$sal_b64$hash_b64`. Si un día se suben los parámetros, los
hashes viejos se siguen pudiendo verificar. La comparación es en tiempo constante (`hmac.compare_digest`).
"""
from __future__ import annotations

import base64
import hashlib
import hmac
import secrets

# Parámetros de OWASP para scrypt (n=2^14 con r=8 usa ~16 MB por intento: caro para un atacante, ~50 ms para el login).
N, R, P = 2**14, 8, 1
LARGO_HASH = 32
CLAVE_MIN = 10  # una contraseña más corta no se acepta al crear la cuenta


def _b64(datos: bytes) -> str:
    return base64.urlsafe_b64encode(datos).decode().rstrip("=")


def _de_b64(texto: str) -> bytes:
    return base64.urlsafe_b64decode(texto + "=" * (-len(texto) % 4))


def _scrypt(clave: str, sal: bytes, n: int, r: int, p: int) -> bytes:
    return hashlib.scrypt(clave.encode(), salt=sal, n=n, r=r, p=p, maxmem=128 * r * n * 2, dklen=LARGO_HASH)


def hashear(clave: str) -> str:
    """El hash de una contraseña nueva, con su sal aleatoria. ValueError si es demasiado corta."""
    if len(clave) < CLAVE_MIN:
        raise ValueError(f"La contraseña tiene que tener al menos {CLAVE_MIN} caracteres.")
    sal = secrets.token_bytes(16)
    return f"scrypt${N}${R}${P}${_b64(sal)}${_b64(_scrypt(clave, sal, N, R, P))}"


def verificar(clave: str, guardado: str) -> bool:
    """True si `clave` corresponde al hash guardado. Un hash mal formado nunca verifica (no lanza)."""
    try:
        nombre, n, r, p, sal, esperado = guardado.split("$")
        if nombre != "scrypt":
            return False
        obtenido = _scrypt(clave, _de_b64(sal), int(n), int(r), int(p))
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(obtenido, _de_b64(esperado))
