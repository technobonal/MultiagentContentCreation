"""version.py — Huella de los contratos (contracts/**/*.schema.json) que el servidor usa para validar.

La página compilada lleva la misma huella (frontend/scripts/huella-contratos.mjs, mismo formato). `GET /api/version` la
publica: si la de la pestaña no coincide, la pestaña es de una versión vieja y se recarga sola en vez de cortar con
«Evento inválido» (2026-12-07). Formato: por cada archivo, en orden de ruta relativa con «/», «ruta\\n» + texto con
saltos LF + «\\n»; sha256, primeros 16 caracteres hex.
"""
from __future__ import annotations

import hashlib
import re
from functools import cache
from pathlib import Path

from app import config


def huella_contratos(carpeta: Path) -> str:
    hash_ = hashlib.sha256()
    archivos = sorted((p.relative_to(carpeta).as_posix(), p) for p in carpeta.rglob("*.schema.json"))
    for relativa, ruta in archivos:
        hash_.update(f"{relativa}\n".encode())
        hash_.update(ruta.read_text(encoding="utf-8").replace("\r\n", "\n").encode())
        hash_.update(b"\n")
    return hash_.hexdigest()[:16]


@cache
def huella_actual() -> str:
    """La del arranque del servidor: los contratos que valida no cambian sin reiniciarlo."""
    return huella_contratos(config.CONTRATOS_DIR)


# La página compilada se reconoce por el nombre con huella de su script principal (`/assets/index-<huella>.js`): cambia
# con CUALQUIER cambio del front, no solo de los contratos (2026-12-07: una pestaña vieja no mostraba «Texto para
# publicar» porque los contratos no habían cambiado).
_SCRIPT_PRINCIPAL = re.compile(r'src="/assets/(index-[A-Za-z0-9_-]+\.js)"')


def pagina_actual(carpeta_dist: Path) -> str | None:
    """El nombre del script principal que sirve el servidor, o None si no hay página compilada (desarrollo con Vite).

    Se lee en cada pedido (es un archivo chico): un `npm run build` sin reiniciar el servidor también cuenta.
    """
    try:
        indice = (carpeta_dist / "index.html").read_text(encoding="utf-8")
    except OSError:
        return None
    encontrado = _SCRIPT_PRINCIPAL.search(indice)
    return encontrado.group(1) if encontrado else None
