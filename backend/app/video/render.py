"""RM1-e · Render del video a MP4 con Remotion (Node), a partir de un guion que manda el navegador.

El navegador manda el guion que la persona está viendo (automático o del Director). Antes de gastar CPU se
comprueba que sea fiel al carrusel aprobado, porque el servidor no confía en lo que llega:
  - cumple el contrato y sus reglas cruzadas (`validar_guion`);
  - cada texto es un texto vigente del lienzo (o, en el cierre, un CTA del catálogo fijo);
  - cada foto es una imagen de ESTE run.
Las fotos viajan al render como data URL (los bytes del run): Chrome sin ventana no necesita la sesión.
Node escribe una línea JSON por avance; acá se reenvían al llamador.
"""

import asyncio
import base64
import json
import re
import tempfile
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Any

from app.agentes.director_video import CATALOGO_CTA
from app.video.guion import validar_guion

RAIZ = Path(__file__).resolve().parents[3]
SCRIPT_RENDER = RAIZ / "video" / "scripts" / "render-guion.mjs"
_SRC = re.compile(r"^/api/runs/(?P<run>[^/]+)/imagenes/(?P<ref>[a-z0-9_-]{1,40})$")


class RenderError(Exception):
    def __init__(self, motivos: list[str]):
        super().__init__("; ".join(motivos))
        self.motivos = motivos


def preparar_guion(
    guion: Any,
    run_id: str,
    textos: Mapping[tuple[int, str], str],
    obtener_imagen: Callable[[str], tuple[bytes, str] | None],
) -> dict:
    """Valida el guion contra el contrato y el carrusel, y devuelve una copia con las fotos como data URL."""
    if not isinstance(guion, dict):
        raise RenderError(["Falta el guion."])
    errores = validar_guion(guion)
    if errores:
        raise RenderError(errores)
    vigentes = {" ".join(t.split()) for t in textos.values() if t}
    catalogo = {cta for lista in CATALOGO_CTA.values() for cta in lista}
    motivos: list[str] = []
    escenas = []
    for i, escena in enumerate(guion["escenas"], start=1):
        texto = " ".join(escena["texto"].split())
        if texto not in vigentes and not (escena["tipo"] == "cierre" and texto in catalogo):
            motivos.append(f"escena {i}: el texto no es uno de los textos aprobados del carrusel")
        nueva = dict(escena)
        if "imagen" in escena:
            m = _SRC.match(escena["imagen"]["src"])
            imagen = obtener_imagen(m["ref"]) if m and m["run"] == run_id else None
            if imagen is None:
                motivos.append(f"escena {i}: la foto no es de este carrusel")
            else:
                datos, mime = imagen
                url = f"data:{mime};base64,{base64.b64encode(datos).decode('ascii')}"
                nueva["imagen"] = {**escena["imagen"], "src": url}
        escenas.append(nueva)
    if motivos:
        raise RenderError(motivos)
    return {**guion, "escenas": escenas}


async def renderizar(
    guion: dict, salida: Path, al_progreso: Callable[[int], None], *, node: str = "node", script: Path = SCRIPT_RENDER
) -> None:
    """Corre el render en Node y avisa el porcentaje. Lanza RenderError si Node falla."""
    salida.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        props = Path(tmp) / "props.json"
        props.write_text(json.dumps({"guion": guion}, ensure_ascii=False), encoding="utf-8")
        proceso = await asyncio.create_subprocess_exec(
            node, str(script), str(props), str(salida),
            cwd=str(script.parent.parent),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        listo = False
        # stderr se lee en paralelo: si se llena su búfer mientras se lee stdout, Node se trabaría.
        assert proceso.stdout is not None and proceso.stderr is not None
        lectura_error = asyncio.create_task(proceso.stderr.read())
        try:
            async for linea in proceso.stdout:
                try:
                    dato = json.loads(linea)
                except json.JSONDecodeError:
                    continue  # avisos de Remotion que no son nuestros
                if dato.get("tipo") == "progreso":
                    al_progreso(int(dato.get("pct", 0)))
                listo = listo or dato.get("tipo") == "listo"
            error = (await lectura_error).decode("utf-8", "replace")
            codigo = await proceso.wait()
        except asyncio.CancelledError:
            proceso.kill()  # la persona se fue: no se sigue gastando CPU
            lectura_error.cancel()
            await proceso.wait()
            raise
    if codigo != 0 or not listo or not salida.is_file():
        ultima = error.strip().splitlines()[-1] if error.strip() else f"código {codigo}"
        raise RenderError([f"No se pudo renderizar el video ({ultima[:200]})."])
