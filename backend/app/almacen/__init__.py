"""almacen — P2 · Dónde viven los datos de la plataforma, para que sobrevivan a un reinicio.

Una interfaz chica y dos implementaciones intercambiables (se elige con `ALMACEN` en el `.env`):
  · `local`: una carpeta del disco (desarrollo y tests; por defecto `backend/datos/almacen`, fuera de Git).
  · `oci`: un bucket de OCI Object Storage (`oci_storage.py`; SD2).

Se piensa como Object Storage desde el principio: objetos enteros por clave, sin «agregar una línea» (Object Storage
no tiene append). Por eso cada run es su propio objeto (`runs/<run_id>/run.json`) en vez de una línea de un .jsonl.
Las claves son relativas y con «/»; P6 (cuentas) les antepondrá `usuarios/<user_id>/` sin cambiar a quien las usa.
Los métodos son síncronos (la red de OCI bloquea): quien los llama desde la API los corre en un hilo.
"""
from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from typing import Protocol

# Segmentos seguros, sin «/» ni «..»: ninguna clave puede salir de su carpeta o prefijo. Admite tildes, espacios y
# paréntesis porque las fuentes y fotos conservan el nombre que les puso la persona.
_SEGMENTO = re.compile(r"[\w()-](?:[\w .()-]{0,119}[\w)-])?")


class AlmacenError(Exception):
    """El almacén no pudo guardar o leer (disco lleno, bucket inaccesible…)."""


def validar_clave(clave: str) -> str:
    """La clave tal cual si es segura; si no, ValueError (nunca debería venir de afuera sin pasar por acá)."""
    partes = clave.split("/")
    if not partes or any(not _SEGMENTO.fullmatch(p) or ".." in p for p in partes):
        raise ValueError(f"Clave de almacén no válida: {clave!r}")
    return clave


@dataclass(frozen=True)
class Objeto:
    clave: str
    bytes: int
    fecha: datetime  # cuándo se guardó (con zona horaria)


class Almacen(Protocol):
    def guardar(self, clave: str, datos: bytes, tipo: str = "application/octet-stream") -> None:
        """Escribe el objeto entero (lo reemplaza si existía)."""

    def leer(self, clave: str) -> bytes | None:
        """El objeto, o None si no existe."""

    def listar(self, prefijo: str) -> list[str]:
        """Las claves que empiezan con `prefijo`, ordenadas."""

    def fechas(self, prefijo: str) -> dict[str, datetime]:
        """Cuándo se guardó cada clave que empieza con `prefijo` (con zona horaria)."""

    def inventario(self) -> tuple[list[Objeto], dict[str, int]]:
        """Todo lo guardado con su tamaño y, aparte, el total (`bytes`, `archivos`) de lo que no es de la plataforma."""

    def borrar(self, clave: str) -> None:
        """Quita el objeto (si no existe, no pasa nada)."""


@lru_cache(maxsize=1)
def almacen_oci() -> Almacen:
    """El almacén de OCI: una sola conexión por proceso (autenticarse en cada pedido sería lento)."""
    from app import config
    from app.almacen import oci_storage

    cliente, namespace = oci_storage.conectar()
    return oci_storage.AlmacenOCI(cliente, namespace, config.OCI_BUCKET_NAME, config.OCI_PREFIJO)


def crear_almacen() -> Almacen:
    """El almacén que pide la configuración."""
    from app import config

    if config.ALMACEN == "local":
        from app.almacen.local import AlmacenLocal

        return AlmacenLocal(config.ALMACEN_DIR)
    if config.ALMACEN == "oci":
        return almacen_oci()
    raise ValueError(f"ALMACEN={config.ALMACEN!r} no existe (opciones: local, oci).")
