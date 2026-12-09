"""SD1 · Invita a una persona (piloto): `python -m app.cuentas.crear_usuario email@dominio "Nombre"`.
Entra con Google con ese email; la contraseña es opcional (respaldo para quien no use Google).

Se corre desde `backend/`. La contraseña se pide por teclado sin mostrarla (nunca como argumento: quedaría en el
historial de la consola). Guarda en el almacén que diga la configuración (`ALMACEN`).
"""
from __future__ import annotations

import getpass
import sys

from app.almacen import crear_almacen
from app.cuentas import CuentaError, Cuentas


USO = ('Uso: python -m app.cuentas.crear_usuario email@dominio "Nombre" [--solo-google]\n'
       "     python -m app.cuentas.crear_usuario --quitar email@dominio")


def main(argv: list[str]) -> int:
    if argv[:1] == ["--quitar"]:
        if len(argv) != 2:
            print(USO)
            return 2
        try:
            quitado = Cuentas(crear_almacen()).quitar_usuario(argv[1])
        except CuentaError as exc:
            print(exc)
            return 1
        print(f"Cuenta quitada: {quitado.email} ({quitado.id})")
        return 0
    solo_google = "--solo-google" in argv
    argv = [a for a in argv if a != "--solo-google"]
    if len(argv) < 1:
        print(USO)
        return 2
    email, nombre = argv[0], (argv[1] if len(argv) > 1 else "")
    clave = "" if solo_google else getpass.getpass("Contraseña de respaldo (Enter: solo entra con Google): ")
    if clave and clave != getpass.getpass("Repetila: "):
        print("Las contraseñas no coinciden.")
        return 1
    try:
        usuario = Cuentas(crear_almacen()).crear_usuario(email, nombre, clave)
    except CuentaError as exc:
        print(exc)
        return 1
    print(f"Cuenta creada: {usuario.email} ({usuario.id})")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
