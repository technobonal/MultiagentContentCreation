"""SD4 · El email que avisa que un video se va a borrar (a los `VIDEOS_DIAS`), para quien no entra a la plataforma.

Sale cuando a un video le quedan `VIDEOS_AVISO_DIAS` o menos. Un email lista todos los que están por vencer y no se
repite para el mismo video; entre dos emails a la misma persona pasan al menos 3 días, así quien crea mucho no recibe uno
por día y aun así se entera de cada video con días de sobra.
"""
from __future__ import annotations

import json
import logging
import time
from collections import defaultdict
from datetime import datetime

from app import config
from app.almacen import AlmacenError, crear_almacen
from app.almacen.inventario import duenos_de
from app.correo import CorreoError, armar, base, configurado, enviar
from app.cuentas import DUENO_LOCAL, Cuentas, puede_ver
from app.runs.metricas import leer_metricas
from app.video.archivo import por_vencer

_log = logging.getLogger(__name__)
PREFIJO_AVISOS = "cuentas/avisos/"
_PAUSA_SEG = 3 * 24 * 3600
_MESES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre",
          "diciembre")


def _dia(iso: str) -> str:
    fecha = datetime.fromisoformat(iso).astimezone()
    return f"{fecha.day} de {_MESES[fecha.month - 1]}"


def _mensaje(usuario, videos: list[dict], fuentes: dict[str, str]):
    lineas = "\n".join(f"• {fuentes.get(v['run_id']) or 'Video'}: hasta el {_dia(v['vence'])}" for v in videos)
    uno = len(videos) == 1
    return armar(
        usuario.email, "Un video tuyo se borra pronto" if uno else f"{len(videos)} videos tuyos se borran pronto",
        [f"Hola, {usuario.nombre}:",
         f"Guardamos los videos {config.VIDEOS_DIAS} días. " + ("Este está" if uno else "Estos están") + " por cumplirlos:",
         lineas, "Descargá los que quieras conservar. Tus textos y carruseles no se borran."],
        ("Ver y descargar", base()), "Te escribimos porque tenés videos guardados en tu cuenta.")


def avisar_vencimientos(ahora: float | None = None) -> int:
    """Manda los avisos que falten. Devuelve cuántos emails salieron. Una falla se reintenta en la próxima vuelta."""
    if not configurado() or not config.CUENTAS:
        return 0
    ahora = time.time() if ahora is None else ahora
    almacen, enviados = crear_almacen(), 0
    try:
        runs = {c.split("/")[1] for c in almacen.listar("videos/")}
        videos = por_vencer(runs)
        if not videos:
            return 0
        duenos = duenos_de(almacen, {v["run_id"] for v in videos})
        fuentes = {m.get("run_id"): m.get("fuente") for m in leer_metricas(config.METRICAS_ARCHIVO)}
        de_cada_uno: dict[str, list[dict]] = defaultdict(list)
        for v in videos:
            de_cada_uno[duenos[v["run_id"]]].append(v)
        for usuario in Cuentas(almacen).todos():
            suyos = [*de_cada_uno.get(usuario.id, []), *(de_cada_uno.get(DUENO_LOCAL, []) if puede_ver(DUENO_LOCAL, usuario) else [])]
            # Solo a emails probados: con el registro abierto, alguien pudo escribir el de otra persona.
            if not suyos or not usuario.verificado:
                continue
            clave = f"{PREFIJO_AVISOS}{usuario.id}.json"
            previo = json.loads(almacen.leer(clave) or b"{}")
            ids = [f"{v['run_id']}/{v['nombre']}" for v in suyos]
            if set(ids) <= set(previo.get("videos", [])) or ahora - previo.get("cuando", 0) < _PAUSA_SEG:
                continue
            try:
                enviar(_mensaje(usuario, sorted(suyos, key=lambda v: v["vence"]), fuentes))
            except CorreoError as exc:  # una dirección que falla no deja sin aviso a los demás
                _log.warning("No salió un aviso de vencimiento: %s", exc)
                continue
            almacen.guardar(clave, json.dumps({"cuando": ahora, "videos": ids}).encode(), "application/json")
            enviados += 1
    except AlmacenError as exc:
        _log.warning("Avisos de vencimiento a medias: %s", exc)
    return enviados
