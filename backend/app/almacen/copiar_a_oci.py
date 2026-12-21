"""Copia el almacén del disco a OCI. No borra nada del disco ni pisa en OCI un objeto distinto.

Desde `backend/`:
  python -m app.almacen.copiar_a_oci --probar   # solo la conexión: escribe un objeto chico y lo vuelve a leer
  python -m app.almacen.copiar_a_oci            # copia todo; se puede repetir (lo ya copiado se saltea)
Cada objeto se vuelve a leer de OCI y se compara byte a byte. Termina con código 1 si algo quedó sin copiar.
"""
from __future__ import annotations

import sys
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

from app import config
from app.almacen import Almacen, AlmacenError, almacen_oci
from app.almacen.local import AlmacenLocal

_TIPOS = {b"{": "application/json", b"[": "application/json", b"\x89": "image/png", b"\xff": "image/jpeg"}


def copiar_uno(origen: Almacen, destino: Almacen, clave: str) -> str:
    """«copiado», «ya estaba», «distinto» (en OCI hay otra versión: no se toca) o «falló»."""
    try:
        datos = origen.leer(clave)
        previo = destino.leer(clave)
        if datos is None:
            return "falló"
        if previo is not None:
            return "ya estaba" if previo == datos else "distinto"
        destino.guardar(clave, datos, _TIPOS.get(datos[:1], "application/octet-stream"))
        return "copiado" if destino.leer(clave) == datos else "falló"
    except AlmacenError as exc:
        print(exc, file=sys.stderr)
        return "falló"


def copiar(origen: Almacen, destino: Almacen, a_la_vez: int = 6) -> dict[str, list[str]]:
    claves = origen.listar("")
    with ThreadPoolExecutor(a_la_vez) as hilos:
        estados = list(hilos.map(lambda c: copiar_uno(origen, destino, c), claves))
    return {estado: [c for c, e in zip(claves, estados) if e == estado] for estado in Counter(estados)}


def main(argv: list[str]) -> int:
    try:
        destino = almacen_oci()
        if "--probar" in argv:
            destino.guardar("prueba/conexion.txt", b"ok", "text/plain")
            bien = destino.leer("prueba/conexion.txt") == b"ok"
            print("Conexión con OCI: bien." if bien else "OCI devolvió otra cosa.")
            return 0 if bien else 1
    except AlmacenError as exc:
        print(exc, file=sys.stderr)
        return 1
    resultado = copiar(AlmacenLocal(config.ALMACEN_DIR), destino)
    print(", ".join(f"{estado}: {len(claves)}" for estado, claves in resultado.items()) or "No hay nada para copiar.")
    pendientes = resultado.get("distinto", []) + resultado.get("falló", [])
    for clave in pendientes[:20]:
        print(f"  revisar: {clave}")
    return 1 if pendientes else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
