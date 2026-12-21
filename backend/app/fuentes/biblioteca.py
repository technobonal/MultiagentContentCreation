"""Biblioteca de fuentes (P2): listar y subir los archivos de la carpeta de fuentes.

La carpeta de fuentes (config.FUENTES_DIR) es la misma que lee `cargar_fuente`: un archivo subido acá
se puede usar enseguida como `referencia` de un run. Reglas:
- Solo .md, .txt y .pdf, con los mismos límites de peso que el cargador (lo que entra, se puede cargar).
- El nombre se limpia (sin carpetas, sin caracteres raros) y nunca se pisa un archivo existente:
  si ya hay uno con ese nombre, se agrega « (2)», « (3)»… al final.
- Un PDF tiene que empezar como PDF («%PDF-»): no se guarda cualquier cosa con extensión .pdf.
- Se escribe a un temporal y se renombra: un corte a mitad de camino no deja un archivo a medias.
"""

from __future__ import annotations

import os
import re
from pathlib import Path

from app import config
from app.fuentes import nube
from app.fuentes.cargador_fuente import EXTENSIONES_OK, FuenteError

NOMBRE_MAX_CHARS = 100
_NO_PERMITIDO = re.compile(r"[^\w .()\-]", re.UNICODE)  # letras (con tildes), dígitos, espacio, . ( ) - _


def tope_bytes(nombre: str) -> int:
    """Peso máximo del archivo según su tipo (un PDF pesa más que su texto)."""
    return config.PDF_MAX_BYTES if Path(nombre).suffix.lower() == ".pdf" else config.FUENTE_MAX_BYTES


def limpiar_nombre(nombre: str) -> str:
    """Nombre simple y seguro: sin carpetas, sin caracteres raros, con una extensión aceptada."""
    base = Path((nombre or "").replace("\\", "/")).name.strip()  # solo el último tramo: nada de rutas
    tallo, sufijo = os.path.splitext(base)
    sufijo = sufijo.lower()
    if sufijo not in EXTENSIONES_OK:
        raise FuenteError(
            "extension_no_soportada",
            f"Extensión no soportada ({sufijo or 'sin extensión'}). Solo se aceptan .md, .txt y .pdf.",
        )
    tallo = re.sub(r"\.{2,}", ".", re.sub(r"\s+", " ", _NO_PERMITIDO.sub("_", tallo))).strip(" .")
    if not tallo:
        raise FuenteError("referencia_invalida", "El nombre del archivo está vacío.")
    return tallo[: NOMBRE_MAX_CHARS - len(sufijo)] + sufijo


def _libre(carpeta: Path, nombre: str) -> str:
    """El mismo nombre si está libre; si no, «nombre (2).ext», «nombre (3).ext»…"""
    tallo, sufijo = os.path.splitext(nombre)
    candidato, n = nombre, 2
    while (carpeta / candidato).exists():
        candidato, n = f"{tallo} ({n}){sufijo}", n + 1
    return candidato


def guardar_fuente(nombre: str, datos: bytes, carpeta: Path | None = None) -> str:
    """Guarda el archivo y devuelve el nombre final (la `referencia` para el run). Lanza FuenteError."""
    carpeta = Path(carpeta) if carpeta is not None else config.FUENTES_DIR
    limpio = limpiar_nombre(nombre)
    if not datos:
        raise FuenteError("fuente_vacia", "El archivo está vacío.")
    tope = tope_bytes(limpio)
    if len(datos) > tope:
        raise FuenteError(
            "fuente_muy_grande", f"El archivo pesa {len(datos) // 1024} KB y el máximo es {tope // 1024} KB."
        )
    if limpio.lower().endswith(".pdf") and not datos.startswith(b"%PDF-"):
        raise FuenteError("pdf_invalido", "El archivo no es un PDF válido.")
    carpeta.mkdir(parents=True, exist_ok=True)
    final = _libre(carpeta, limpio)
    temporal = carpeta / f".{final}.subiendo"
    temporal.write_bytes(datos)
    os.replace(temporal, carpeta / final)
    nube.publicar(carpeta / final)
    return final


def listar_fuentes(carpeta: Path | None = None) -> list[dict]:
    """Las fuentes que se pueden usar, la más reciente primero: nombre, tipo, peso y fecha de cambio."""
    carpeta = Path(carpeta) if carpeta is not None else config.FUENTES_DIR
    if not carpeta.is_dir():
        return []
    archivos = [
        r for r in carpeta.iterdir()
        if r.is_file() and not r.name.startswith(".") and r.suffix.lower() in EXTENSIONES_OK
    ]
    archivos.sort(key=lambda r: (-r.stat().st_mtime, r.name))
    return [
        {"nombre": r.name, "tipo": r.suffix.lower().lstrip("."), "bytes": r.stat().st_size,
         "modificada": int(r.stat().st_mtime), "vence": nube.vence(r.stat().st_mtime)}
        for r in archivos
    ]
