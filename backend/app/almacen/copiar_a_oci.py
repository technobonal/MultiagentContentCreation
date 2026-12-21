"""Copia a OCI el almacén del disco, los videos (`videos/`) y el aprendizaje (`aprendizaje/`). No borra nada del disco ni pisa en OCI un objeto distinto.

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
from app.fuentes.nube import archivos_del_disco
from app.runs.bitacora import leer_lineas, subir

_TIPOS = {b"{": "application/json", b"[": "application/json", b"\x89": "image/png", b"\xff": "image/jpeg", b"\0": "video/mp4",
          b"%": "application/pdf"}


def copiar_uno(origen: Almacen, destino: Almacen, clave: str, prefijo: str = "") -> str:
    """«copiado», «ya estaba», «distinto» (en OCI hay otra versión: no se toca) o «falló»."""
    try:
        datos = origen.leer(clave)
        previo = destino.leer(prefijo + clave)
        if datos is None:
            return "falló"
        if previo is not None:
            return "ya estaba" if previo == datos else "distinto"
        destino.guardar(prefijo + clave, datos, _TIPOS.get(datos[:1], "application/octet-stream"))
        return "copiado" if destino.leer(prefijo + clave) == datos else "falló"
    except AlmacenError as exc:
        print(exc, file=sys.stderr)
        return "falló"


def copiar(origen: Almacen, destino: Almacen, a_la_vez: int = 6, prefijo: str = "") -> dict[str, list[str]]:
    claves = [c for c in origen.listar("") if not c.endswith(".parcial.mp4")]
    with ThreadPoolExecutor(a_la_vez) as hilos:
        estados = list(hilos.map(lambda c: copiar_uno(origen, destino, c, prefijo), claves))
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
    pendientes: list[str] = []
    for nombre, carpeta, prefijo in (("Runs, fotos y cuentas", config.ALMACEN_DIR, ""), ("Videos", config.VIDEOS_DIR, "videos/")):
        resultado = copiar(AlmacenLocal(carpeta), destino, prefijo=prefijo)
        print(f"{nombre}: " + (", ".join(f"{e} {len(c)}" for e, c in resultado.items()) or "nada para copiar"))
        pendientes += resultado.get("distinto", []) + resultado.get("falló", [])
    subidas = {clave: copiar_uno(AlmacenLocal(ruta.parent), destino, ruta.name, clave.removesuffix(ruta.name))
               for clave, ruta in archivos_del_disco().items()}
    print("Fuentes y fotos subidas: " + (", ".join(f"{e} {n}" for e, n in Counter(subidas.values()).items()) or "nada para copiar"))
    pendientes += [clave for clave, estado in subidas.items() if estado in ("distinto", "falló")]
    try:
        for ruta in (config.METRICAS_ARCHIVO, config.RECHAZOS_ARCHIVO):
            registros = leer_lineas(ruta)
            print(f"{ruta.stem}: {len(registros)} en el disco, {subir(ruta, registros, destino)} copiados")
        if config.LECCIONES_ARCHIVO.is_file():
            estado = copiar_uno(AlmacenLocal(config.LECCIONES_ARCHIVO.parent), destino, "lecciones.json", "aprendizaje/")
            print(f"lecciones: {estado}")
            pendientes += ["lecciones.json"] if estado in ("distinto", "falló") else []
    except AlmacenError as exc:
        pendientes.append(str(exc))
    for clave in pendientes[:20]:
        print(f"  revisar: {clave}")
    return 1 if pendientes else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
