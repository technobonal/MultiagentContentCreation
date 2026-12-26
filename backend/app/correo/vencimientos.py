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
_TEXTOS = {
    "es": {
        "meses": "enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre",
        "asunto_uno": "Un video tuyo se borra pronto", "asunto": "{n} videos tuyos se borran pronto", "hola": "Hola, {nombre}:",
        "guardamos_uno": "Guardamos los videos {dias} días. Este está por cumplirlos:",
        "guardamos": "Guardamos los videos {dias} días. Estos están por cumplirlos:", "linea": "• {video}: hasta el {dia} de {mes}",
        "descarga": "Descarga los que quieras conservar. Tus textos y carruseles no se borran.", "boton": "Ver y descargar",
        "pie": "Te escribimos porque tienes videos guardados en tu cuenta.",
    },
    "pt-BR": {
        "meses": "janeiro fevereiro março abril maio junho julho agosto setembro outubro novembro dezembro",
        "asunto_uno": "Um vídeo seu será apagado em breve", "asunto": "{n} vídeos seus serão apagados em breve", "hola": "Olá, {nombre}:",
        "guardamos_uno": "Guardamos os vídeos por {dias} dias. Este está perto do prazo:",
        "guardamos": "Guardamos os vídeos por {dias} dias. Estes estão perto do prazo:", "linea": "• {video}: até {dia} de {mes}",
        "descarga": "Baixe os que quiser manter. Seus textos e carrosséis não serão apagados.", "boton": "Ver e baixar",
        "pie": "Escrevemos porque você tem vídeos guardados na sua conta.",
    },
}


def _mensaje(usuario, videos: list[dict], fuentes: dict[str, str]):
    t = _TEXTOS.get(usuario.idioma, _TEXTOS["es"])
    uno, meses = "_uno" if len(videos) == 1 else "", t["meses"].split()

    def linea(v: dict) -> str:
        fecha = datetime.fromisoformat(v["vence"]).astimezone()
        return t["linea"].format(video=fuentes.get(v["run_id"]) or "Video", dia=fecha.day, mes=meses[fecha.month - 1])

    return armar(
        usuario.email, t["asunto" + uno].format(n=len(videos)),
        [t["hola"].format(nombre=usuario.nombre), t["guardamos" + uno].format(dias=config.VIDEOS_DIAS),
         "\n".join(map(linea, videos)), t["descarga"]],
        (t["boton"], base()), t["pie"], usuario.idioma)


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
