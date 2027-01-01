"""Orquestador del póster en modo real (RM1-d4-b2): UN Director creativo, revisor por código y aprobación humana.

Flujo: run_iniciada (pieza «poster», 1 página, multiplataforma y el enlace del QR) → fuente_indexada →
plantilla_elegida → el Director creativo anota sus 6 especialidades en vivo (`nota_director`) y propone los textos
(`texto_propuesto`) → el director de arte (código) compone la página → el revisor (código, sin otra llamada al LLM)
emite una verificación por dato y un hallazgo por lo que no cuadra → aprobacion_solicitada. El cierre (decisión de una
persona y run_finalizada) es el mismo del carrusel (`_finalizar`).

Fidelidad (decisión de Frank, 2026-12-14): los datos críticos (cuándo, dónde, oferta) llevan cita y se verifican; los
campos libres solo se controlan en sus cifras. Mapeo a eventos:
- dato crítico con cita literal que lo respalda → `respaldada` con su cita;
- dato crítico que su cita no respalda → `no_respaldada` + hallazgo bloqueante (una fecha mal no puede salir);
- cita que no está literal en la fuente → `no_verificada` (rojo en el semáforo, nunca abre hallazgo: invariante);
- cifra de un campo libre que la fuente no trae → `no_respaldada` + hallazgo mayor;
- dato crítico obligatorio que la fuente no trae → hallazgo bloqueante para que una persona lo complete.
"""

import asyncio
from dataclasses import replace
from typing import Any

from app.agentes.director_poster import CAMPOS_CRITICOS, Hallazgo, ResultadoPoster
from app.agentes.foto_de_fuente import huecos_de_ficha
from app.agentes.redactor import TextoSlide
from app.agentes.verificar_hechos import HechoUbicado
from app import config
from app.fuentes.cargador_fuente import FuenteCargada
from app.runs.registro import Ejecucion
from app.runs.reverificar_poster import reverificador_poster
from app.runs.sello import calcular_sello, decidir_estado_final, hallazgos_abiertos
from app.variantes import elegir_efecto
from app.video.reel_auto import marca_reel

SLIDE = 1  # el póster es una sola página


def es_poster(ficha: dict) -> bool:
    return str(ficha.get("formato", "")).startswith("poster")


def payload_run_iniciada(ejecucion: Ejecucion) -> dict:
    """run_iniciada del póster: una página, multiplataforma y, si hay, el enlace que el lienzo convierte en QR."""
    entrada = ejecucion.entrada
    fuente = entrada["fuente"]
    enlace = entrada.get("recursos", {}).get("enlace")
    return {
        "entrada_ref": ejecucion.run_id,
        "plataforma": "multiplataforma",
        "pieza": "poster",
        "idioma_salida": fuente["idioma_salida"],
        "num_slides": 1,
        "verificacion": "verificada",
        "fuente": {"tipo": fuente["tipo"], "atribucion": fuente["atribucion"], "licencia": fuente["licencia"]},
        **({"enlace": enlace} if enlace else {}),
        **marca_reel(entrada),  # PO1-c5: «Póster + Reel»
        **({"marca": ejecucion.marca} if ejecucion.marca else {}),
    }


def _cita(h: HechoUbicado | None) -> dict | None:
    return None if h is None else {"fragmento": h.texto, "inicio": h.inicio, "fin": h.fin}


def revision_en_eventos(r: ResultadoPoster) -> list[tuple[str, dict]]:
    """Los eventos del revisor (tipo, payload), en orden: por campo, su verificación y su hallazgo si lo hay."""
    por_campo: dict[str, list[Hallazgo]] = {}
    for h in r.hallazgos:
        por_campo.setdefault(h.campo, []).append(h)
    eventos: list[tuple[str, dict]] = []
    n_afirmacion = n_hallazgo = 0

    def verificacion(texto: str, veredicto: str, cita: HechoUbicado | None, motivo: str) -> None:
        nonlocal n_afirmacion
        n_afirmacion += 1
        eventos.append(("verificacion_fidelidad", {
            "afirmacion_id": f"a{n_afirmacion}", "afirmacion": texto, "clasificacion": "factual",
            "veredicto": veredicto, "cita": _cita(cita), "motivo": motivo,
        }))

    def hallazgo(h: Hallazgo, gravedad: str, dimension: str, evidencia: str, accion: str) -> None:
        nonlocal n_hallazgo
        n_hallazgo += 1
        eventos.append(("hallazgo_abierto", {
            "hallazgo_id": f"h{n_hallazgo}", "dimension": dimension, "gravedad": gravedad, "evidencia": evidencia,
            "explicacion": f"{h.campo}: {h.motivo}", "accion": accion, "responsable": "director_creativo",
        }))

    for campo, texto in r.textos.items():
        propios = por_campo.get(campo, [])
        if campo in CAMPOS_CRITICOS:
            cita = r.citas.get(campo)
            if cita is None:  # la cita no está literal en la fuente: no se pudo verificar (rojo, sin hallazgo)
                verificacion(texto, "no_verificada", None, "La cita del dato no aparece literal en la fuente.")
            elif propios:
                verificacion(texto, "no_respaldada", cita, "; ".join(h.motivo for h in propios))
                for h in propios:
                    hallazgo(h, "bloqueante", "fidelidad", cita.texto, "Copiar el dato tal como lo dice la fuente.")
            else:
                verificacion(texto, "respaldada", cita, "El dato coincide con la cita de la fuente.")
        else:
            for h in propios:  # campo libre: solo sus cifras se controlan
                verificacion(texto, "no_respaldada", None, h.motivo)
                hallazgo(h, "mayor", "fidelidad", texto, "Quitar la cifra o usar la que dice la fuente.")
    for h in por_campo.values():
        for faltante in (x for x in h if x.tipo == "dato_faltante"):
            hallazgo(faltante, "bloqueante", "estructura", f"Campo «{faltante.campo}» sin texto",
                     "Completar el dato a mano con lo que corresponda.")
    return eventos


async def correr_poster(
    ejecucion: Ejecucion, fuente: FuenteCargada, cliente: Any, kit: dict, agentes: Any, medidor: Any,
    esperar_aprobacion: bool = False,
) -> Any:
    """Del inicio a `aprobacion_solicitada` (incluida). Devuelve el `_Cierre` que termina `_finalizar`."""
    from app.runs.orquestador_real import (  # import diferido: orquestador_real despacha hacia este módulo
        _Cierre, _colocar_fotos, _emitir_arte, _fotos_propias, _payload_fuente_indexada, _payload_plantilla,
        _preparar_fotos,
        disposiciones_sin_foto, ficha_con_disposiciones,
    )

    entrada, resolucion = ejecucion.entrada, ejecucion.resolucion
    ficha_plantilla = resolucion.ficha
    await ejecucion.emitir(agente="sistema", tipo="run_iniciada", payload=payload_run_iniciada(ejecucion))
    await ejecucion.emitir(agente="sistema", tipo="fuente_indexada", payload=_payload_fuente_indexada(fuente))
    # P1 (2026-12-24): el título del póster lleva efecto de letra como la portada del carrusel (el pedido o, en
    # «Automático», el que toque según el run). Sin `efectos` en la ficha, nada cambia.
    diseno = entrada.get("diseno") or {}
    efecto = elegir_efecto(ficha_plantilla, ejecucion.run_id, diseno.get("efecto"), config.EFECTO_TEXTO)
    await ejecucion.emitir(agente="director_arte", tipo="plantilla_elegida",
                           payload=_payload_plantilla(resolucion, efecto=efecto))

    # PF1: la foto propia (si el diseño tiene hueco y la persona eligió una) se prepara ANTES de escribir, como en el
    # carrusel: si su forma cambia la disposición, el Director escribe con los límites de esa disposición.
    with medidor.etapa("fotos"):
        propias = await asyncio.to_thread(_fotos_propias, ejecucion)
        # RV3g: con el permiso de la persona, el PDF llena el hueco que no tiene foto propia (como en el carrusel).
        fotos = {**await _preparar_fotos(ejecucion, fuente, agentes, ocupados=frozenset(propias)), **propias}
    if any(getattr(f, "disposicion", "base") != "base" for f in fotos.values()):
        resolucion = replace(resolucion, ficha=ficha_con_disposiciones(ficha_plantilla, huecos_de_ficha(ficha_plantilla), fotos))
        ejecucion.resolucion = resolucion  # revisor, semáforo y reverificación miden contra el mismo espacio
    ficha = resolucion.ficha

    # Las notas llegan en vivo desde el streaming (callback síncrono): una cola las emite en orden, sin cruzarse.
    cola: asyncio.Queue[tuple[str, str] | None] = asyncio.Queue()

    async def emitir_notas() -> None:
        while (nota := await cola.get()) is not None:
            await ejecucion.emitir(agente="director_creativo", tipo="nota_director",
                                   payload={"rol": nota[0], "nota": nota[1]})

    emisor = asyncio.create_task(emitir_notas())
    try:
        with medidor.etapa("director_creativo"):
            r: ResultadoPoster = await agentes.dirigir_poster(
                cliente, fuente, ficha, objetivo=entrada["destino"]["objetivo"],
                idioma=entrada["fuente"]["idioma_salida"], al_rol=lambda rol, nota: cola.put_nowait((rol, nota)),
            )
    finally:
        cola.put_nowait(None)
        await emisor
    for campo, texto in r.textos.items():
        await ejecucion.emitir(agente="director_creativo", tipo="texto_propuesto", slide=SLIDE,
                               payload={"campo": campo, "texto": texto})

    # El director de arte (código) compone la página con los textos del Director.
    texto_slide = TextoSlide(SLIDE, dict(r.textos), tuple(r.citas.values()), r.modelo, r.fallback)
    with medidor.etapa("director_arte"):
        await _emitir_arte(ejecucion, agentes.componer_slide(ficha["slides"][0], kit, texto_slide),
                           sin_foto=disposiciones_sin_foto(ficha_plantilla, fotos), dormir=agentes.dormir)
        await _colocar_fotos(ejecucion, fotos, agentes, ficha_plantilla)

    # El revisor es código: verificaciones y hallazgos ya calculados por el Director, sin otra llamada.
    verificaciones = []
    for tipo, payload in revision_en_eventos(r):
        await ejecucion.emitir(agente="revisor", tipo=tipo, slide=SLIDE, payload=payload)
        if tipo == "verificacion_fidelidad":
            verificaciones.append({"slide": SLIDE, "payload": payload})

    sello = calcular_sello(verificaciones)
    estado_final = decidir_estado_final(ejecucion.eventos)
    if esperar_aprobacion:
        ejecucion.abrir_decision()
    await ejecucion.emitir(
        agente="sistema", tipo="aprobacion_solicitada",
        payload={"estado_revision": estado_final, "hallazgos_abiertos": len(hallazgos_abiertos(ejecucion.eventos)),
                 "sello": sello},
    )
    if esperar_aprobacion:
        ejecucion.avisar_cambio()
    return _Cierre(estado_final, sello, reverificador_poster(ejecucion, fuente) if esperar_aprobacion else None)
