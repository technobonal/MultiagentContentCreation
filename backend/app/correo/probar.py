"""Envía un correo de prueba: `python -m app.correo.probar alguien@ejemplo.com` (desde backend/)."""
import sys

from app.correo import CorreoError, armar, base, configurado, enviar


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__)
        return 2
    if not configurado():
        print("Falta configurar el correo en el .env: SMTP_SERVIDOR, SMTP_USUARIO y SMTP_CLAVE.")
        return 1
    try:
        enviar(armar(argv[0], "Prueba de correo", ["Si estás leyendo esto, los emails de la plataforma funcionan."],
                     ("Abrir la plataforma", base())))
    except CorreoError as exc:
        print(exc)
        return 1
    print("Enviado. Si no lo ves en un minuto, mirá en Spam.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
