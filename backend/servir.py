"""Arranque «siempre encendido» (S2): el backend en modo real, sin ventana, sirviendo también la página.

Lo lanza Windows al iniciar sesión (windows/instalar.bat deja un acceso en la carpeta Inicio) con pythonw,
que no abre consola. Como pythonw no tiene dónde escribir, todo el registro va a backend/datos/servidor.log
(fuera de Git). Escucha solo en 127.0.0.1: la plataforma no queda expuesta a la red.
"""

import os
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
os.chdir(AQUI)  # el acceso de Inicio no fija la carpeta de trabajo
sys.path.insert(0, str(AQUI))
os.environ.setdefault("MODO_RUN", "real")

REGISTRO = AQUI / "datos" / "servidor.log"
REGISTRO_MAX_BYTES = 5 * 1024 * 1024


def _abrir_registro():
    """Archivo de registro; si pasó el tope, el anterior queda como servidor.log.1 (uno solo)."""
    REGISTRO.parent.mkdir(parents=True, exist_ok=True)
    if REGISTRO.exists() and REGISTRO.stat().st_size > REGISTRO_MAX_BYTES:
        REGISTRO.replace(REGISTRO.with_name("servidor.log.1"))
    return open(REGISTRO, "a", encoding="utf-8", buffering=1)


if __name__ == "__main__":
    sys.stdout = sys.stderr = _abrir_registro()  # antes de importar uvicorn: su registro toma estos flujos
    import uvicorn

    # Un solo worker siempre: los runs viven en memoria.
    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, workers=1)
