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


def main(argv: list[str]) -> int:
    if len(argv) < 1:
        print('Uso: python -m app.cuentas.crear_usuario email@dominio "Nombre"')
        return 2
    email, nombre = argv[0], (argv[1] if len(argv) > 1 else "")
    clave = getpass.getpass("Contraseña de respaldo (Enter: solo entra con Google): ")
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
