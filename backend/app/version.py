"""version.py — Huella de los contratos (contracts/**/*.schema.json) que el servidor usa para validar.

La página compilada lleva la misma huella (frontend/scripts/huella-contratos.mjs, mismo formato). `GET /api/version` la
publica: si la de la pestaña no coincide, la pestaña es de una versión vieja y se recarga sola en vez de cortar con
«Evento inválido» (2026-12-07). Formato: por cada archivo, en orden de ruta relativa con «/», «ruta\\n» + texto con
saltos LF + «\\n»; sha256, primeros 16 caracteres hex.
"""
from __future__ import annotations

import hashlib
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
