"""portada.py — E3 · Lo mínimo para dibujar la portada de una pieza en «Mis piezas», sin cargar el run entero.

Un run guardado trae cientos de eventos y todas sus fotos; la galería pide varias portadas juntas. Acá se lee solo el
`run.json` y se devuelven los eventos que cambian el dibujo del slide 1, con los textos de todos los slides (el título
usa la misma letra que los demás). El navegador los aplica con el mismo reductor que el lienzo: la portada es la pieza,
no una imitación. Los runs terminados quedan en una memoria chica; el resto se arma cada vez.
"""
from __future__ import annotations

import json
from collections import OrderedDict
from collections.abc import Mapping, Sequence
from typing import Any

from app.almacen import Almacen
from app.runs import persistencia
from app.runs.aprobacion import textos_vigentes

TOPE_MEMORIA = 60  # con sus eventos: así abrir una pieza que se vio en la galería no vuelve a la nube
_DE_TODA_LA_PIEZA = {"run_iniciada", "plantilla_elegida", "escribir_texto", "corregir", "editada"}
_DEL_PRIMERO = {"colocar_fondo", "colocar_imagen"}
_memoria: OrderedDict[str, dict] = OrderedDict()  # run_id -> ficha (`leer_guardada`)


def armar(entrada: Mapping[str, Any], eventos: Sequence[Mapping[str, Any]], ajustes: Mapping[str, Any]) -> dict:
    inicio = next((e.get("payload") or {} for e in eventos if e.get("tipo") == "run_iniciada"), {})
    titulo = textos_vigentes(eventos).get((1, "titulo"), "")
    for t in ajustes.get("textos") or ():
        if t.get("slide") == 1 and t.get("campo") == "titulo":
            titulo = t.get("texto") or titulo
    return {
        "pieza": inicio.get("pieza") or "carrusel",
        "titulo": titulo,
        "publicacion": (entrada.get("destino") or {}).get("publicacion"),
        "eventos": [e for e in eventos if e.get("tipo") in _DE_TODA_LA_PIEZA
                    or (e.get("tipo") in _DEL_PRIMERO and e.get("slide") == 1)],
        "ajustes": dict(ajustes),
    }


def leer_guardada(almacen: Almacen, run_id: str) -> dict | None:
    """`{"dueno", "entrada", "portada", "imagenes", "eventos", "terminada"}` de un run guardado, o None si no existe o está dañado. No lee las fotos."""
    if run_id in _memoria:
        _memoria.move_to_end(run_id)
        return _memoria[run_id]
    try:
        crudo = almacen.leer(persistencia.clave_run(run_id))
        datos = json.loads(crudo) if crudo is not None else None
    except ValueError:  # un id que no puede ser clave, o un guardado dañado
        return None
    if not isinstance(datos, dict) or datos.get("version") != persistencia.VERSION or datos.get("run_id") != run_id:
        return None
    ficha = {
        "dueno": datos.get("dueno") or "local",
        "entrada": datos.get("entrada") or {},
        "portada": armar(datos.get("entrada") or {}, datos.get("eventos") or [], datos.get("ajustes") or {}),
        "imagenes": dict(datos.get("imagenes") or {}),
        "eventos": list(datos.get("eventos") or []),
        "terminada": datos.get("estado") == "terminada",
    }
    if ficha["terminada"]:  # uno abierto todavía puede cambiar
        _memoria[run_id] = ficha
        while len(_memoria) > TOPE_MEMORIA:
            _memoria.popitem(last=False)
    return ficha


def olvidar(run_id: str) -> None:
    """La pieza se retocó (o se borró): la próxima vez se vuelve a leer."""
    _memoria.pop(run_id, None)


def olvidar_de(dueno: str) -> None:
    """Se eliminó una cuenta: no queda nada suyo en la memoria."""
    for run_id in [r for r, f in _memoria.items() if f["dueno"] == dueno]:
        _memoria.pop(run_id, None)
