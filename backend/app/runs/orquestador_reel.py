"""Orquestador del Reel solo en modo real (PO1-c5, c5-8a): UN Director del Reel, revisor por código y aprobación humana.

Pedido de Frank (2026-12-15): «tiene que ser un solo agente con sus roles de planificación, no tiene que seguir la
lógica de los carruseles, tiene que ser violento y rápido». Mismo molde que el póster (`orquestador_poster.py`):

run_iniciada (pieza «reel») → fuente_indexada → el Director del Reel anota sus 6 roles en vivo (`nota_director`) y
escribe las escenas → cada escena sale como `texto_propuesto` + `escribir_texto` con su número en `slide` (la pantalla
del Reel en vivo ya sabe dibujarlas: portada = titulo, dato/frase = cuerpo, cierre = cta) → el revisor (código, sin
otra llamada) emite una verificación por escena con cita y un hallazgo por lo que no cuadra → aprobacion_solicitada.
El cierre (decisión de una persona y run_finalizada) es el mismo del carrusel (`_finalizar`). El guion queda en
`ejecucion.guion_reel`: al aprobar, el Reel automático lo renderiza directo, sin otra llamada al LLM.
"""

import asyncio
from typing import Any

from app.agentes.director_poster import Hallazgo
from app.agentes.director_reel import CAMPO_DE_TIPO, MAX_ESCENAS, ResultadoReel
from app.fuentes.cargador_fuente import FuenteCargada
from app.runs.registro import Ejecucion
from app.runs.sello import calcular_sello, decidir_estado_final, hallazgos_abiertos
from app.video.reel_auto import marca_reel, pedido_video


def es_reel_solo(entrada: dict | None) -> bool:
    """¿La persona pidió «Reel» solo? (con Carrusel + Reel o Póster + Reel, el Reel sale de la pieza aprobada)."""
    pedido = pedido_video(entrada)
    return bool(pedido and pedido.get("principal"))


def payload_run_iniciada(ejecucion: Ejecucion) -> dict:
    """run_iniciada del Reel: multiplataforma; num_slides es el tope de escenas (las reales llegan con sus textos)."""
    fuente = ejecucion.entrada["fuente"]
    return {
        "entrada_ref": ejecucion.run_id,
        "plataforma": "multiplataforma",
        "pieza": "reel",
        "idioma_salida": fuente["idioma_salida"],
        "num_slides": MAX_ESCENAS,
        "verificacion": "verificada",
        "fuente": {"tipo": fuente["tipo"], "atribucion": fuente["atribucion"], "licencia": fuente["licencia"]},
        **marca_reel(ejecucion.entrada),  # reel = principal y el estilo pedido
    }


def revision_en_eventos(r: ResultadoReel) -> list[tuple[int, str, dict]]:
    """Los eventos del revisor (slide, tipo, payload), por escena: su verificación y su hallazgo si lo hay."""
    por_escena: dict[int, list[Hallazgo]] = {}
    for h in r.hallazgos:
        por_escena.setdefault(int(h.campo.split()[-1]), []).append(h)
    eventos: list[tuple[int, str, dict]] = []
    n_afirmacion = n_hallazgo = 0
    for i, escena in enumerate(r.guion["escenas"], start=1):
        propios = por_escena.get(i, [])
        cita = r.citas.get(i)
        con_cita = escena["tipo"] in ("dato", "frase")
        if not con_cita and not propios:
            continue  # portada y cierre sin cifras de más: nada que verificar
        n_afirmacion += 1
        if any(h.tipo == "cita_no_literal" for h in propios):  # no se pudo verificar: rojo, sin hallazgo (invariante)
            veredicto, motivo = "no_verificada", "La cita de la escena no aparece literal en la fuente."
        elif propios:
            veredicto, motivo = "no_respaldada", "; ".join(h.motivo for h in propios)
        else:
            veredicto, motivo = "respaldada", "La escena coincide con la cita de la fuente."
        eventos.append((i, "verificacion_fidelidad", {
            "afirmacion_id": f"a{n_afirmacion}", "afirmacion": escena["texto"], "clasificacion": "factual",
            "veredicto": veredicto,
            "cita": None if cita is None else {"fragmento": cita.texto, "inicio": cita.inicio, "fin": cita.fin},
            "motivo": motivo,
        }))
        for h in (x for x in propios if x.tipo != "cita_no_literal"):
            n_hallazgo += 1
            eventos.append((i, "hallazgo_abierto", {
                "hallazgo_id": f"h{n_hallazgo}", "dimension": "fidelidad", "gravedad": "mayor",
                "evidencia": cita.texto if cita else escena["texto"], "explicacion": f"{h.campo}: {h.motivo}",
                "accion": "Quitar la cifra o usar la que dice la fuente.", "responsable": "director_creativo",
            }))
    return eventos


async def correr_reel(
    ejecucion: Ejecucion, fuente: FuenteCargada, cliente: Any, kit: dict, agentes: Any, medidor: Any,
    esperar_aprobacion: bool = False,
) -> Any:
    """Del inicio a `aprobacion_solicitada` (incluida). Devuelve el `_Cierre` que termina `_finalizar`."""
    from app.runs.orquestador_real import _Cierre, _payload_fuente_indexada  # diferido: orquestador_real despacha acá

    entrada = ejecucion.entrada
    pedido = pedido_video(entrada) or {}
    await ejecucion.emitir(agente="sistema", tipo="run_iniciada", payload=payload_run_iniciada(ejecucion))
    await ejecucion.emitir(agente="sistema", tipo="fuente_indexada", payload=_payload_fuente_indexada(fuente))

    # Las notas llegan en vivo desde el streaming (callback síncrono): una cola las emite en orden, sin cruzarse.
    cola: asyncio.Queue[tuple[str, str] | None] = asyncio.Queue()

    async def emitir_notas() -> None:
        while (nota := await cola.get()) is not None:
            await ejecucion.emitir(agente="director_creativo", tipo="nota_director",
                                   payload={"rol": nota[0], "nota": nota[1]})

    emisor = asyncio.create_task(emitir_notas())
    atribucion = entrada["fuente"]["atribucion"].strip()
    try:
        with medidor.etapa("director_reel"):
            r: ResultadoReel = await agentes.dirigir_reel(
                cliente, fuente, idioma=entrada["fuente"]["idioma_salida"], estilo=pedido.get("estilo", "tipografia_cinetica"),
                pista=(pedido.get("musica") or {}).get("pista"), atribucion=f"Fuente: {atribucion}" if atribucion else "",
                al_rol=lambda rol, nota: cola.put_nowait((rol, nota)),
            )
    finally:
        cola.put_nowait(None)
        await emisor
    ejecucion.guion_reel = r.guion

    for i, escena in enumerate(r.guion["escenas"], start=1):
        campo = CAMPO_DE_TIPO[escena["tipo"]]
        await ejecucion.emitir(agente="director_creativo", tipo="texto_propuesto", slide=i,
                               payload={"campo": campo, "texto": escena["texto"]})
        await ejecucion.emitir(agente="director_arte", tipo="escribir_texto", slide=i,
                               payload={"campo": campo, "texto": escena["texto"]})

    verificaciones = []
    for slide, tipo, payload in revision_en_eventos(r):
        await ejecucion.emitir(agente="revisor", tipo=tipo, slide=slide, payload=payload)
        if tipo == "verificacion_fidelidad":
            verificaciones.append({"slide": slide, "payload": payload})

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
    if ejecucion.al_pedir_aprobacion:  # c5-8c: el MP4 se renderiza mientras la persona mira el Reel
        ejecucion.al_pedir_aprobacion()
    return _Cierre(estado_final, sello, None)
