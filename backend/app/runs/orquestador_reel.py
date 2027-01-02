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
import logging
from dataclasses import dataclass
from typing import Any

from app.agentes.director_poster import Hallazgo
from app.agentes.director_reel import CAMPO_DE_TIPO, MAX_ESCENAS, ResultadoReel
from app.agentes.foto_de_fuente import Disposicion, Hueco, repartir_en_escenas
from app.agentes.fotos_propias import preparar_fotos_propias
from app.cuentas import carpeta_fuentes_de
from app.fuentes.fotos import carpeta_fotos
from app.resolution import MAX_FOTOS_REEL
from app.fuentes.cargador_fuente import FuenteCargada
from app.runs.registro import Ejecucion
from app.runs.sello import calcular_sello, decidir_estado_final, hallazgos_abiertos
from app.video.reel_auto import marca_reel, pedido_video, publicacion_de


log = logging.getLogger(__name__)

# c5-8f · Las fotos del PDF se recortan a 9:16 (720×1280 alcanza para el video y pesa poco en el render). Las de la
# persona van enteras, con ese mismo lado mayor (pedido de Frank, 2027-01-01).
ANCHO_FOTO_REEL, ALTO_FOTO_REEL = 720, 1280


def fotos_del_reel(ejecucion: Ejecucion) -> dict[int, Any]:
    """c5-8f · {escena: FotoPropia} de las fotos que la persona eligió para su Reel. Nunca tumba el run."""
    imagenes = ejecucion.entrada.get("recursos", {}).get("imagenes", [])
    if not imagenes:
        return {}
    huecos = [Hueco(n, f"foto_{n}", ANCHO_FOTO_REEL, ALTO_FOTO_REEL) for n in range(1, MAX_FOTOS_REEL + 1)]
    try:
        carpeta = carpeta_fotos(carpeta_fuentes_de(ejecucion.dueno))
        fotos = preparar_fotos_propias(imagenes, huecos, carpeta, lado_entera=ALTO_FOTO_REEL)
    except Exception as exc:  # noqa: BLE001 - una foto que no se puede abrir no impide el Reel
        log.warning("No se pudieron preparar las fotos del Reel (%s): %s", type(exc).__name__, exc)
        return {}
    return {int(campo.split("_")[1]): foto for campo, foto in fotos.items()}


# RV3f · Las páginas de un PDF suelen ser apaisadas y no dan un 9:16 sin texto encima: ahí se usa un recorte 4:5.
RECORTE_4_5 = Disposicion("vertical_4_5", 720, 900, 0.1)


@dataclass(frozen=True)
class FotoDelPdf:
    datos: bytes
    mime: str
    licencia: str
    texto_alternativo: str


async def preparar_fotos_del_pdf(ejecucion: Ejecucion, fuente: FuenteCargada, agentes: Any, licencia: str) -> Any:
    """RV3f · Las fotos del PDF que pueden ir en el Reel, solo con el permiso de la persona. Nunca tumba el run."""
    if not licencia:
        return {}
    huecos = [Hueco(n, f"foto_{n}", ANCHO_FOTO_REEL, ALTO_FOTO_REEL, alternativas=(RECORTE_4_5,))
              for n in range(1, MAX_ESCENAS)]  # la última escena es el cierre: sin foto
    try:
        carpeta = await asyncio.to_thread(carpeta_fuentes_de, ejecucion.dueno)
        return await agentes.preparar_fotos(fuente, huecos, carpeta=carpeta)
    except Exception as exc:  # noqa: BLE001 - las fotos son opcionales
        log.warning("No se pudieron preparar las fotos del PDF para el Reel (%s): %s", type(exc).__name__, exc)
        return {}


def sumar_fotos_del_pdf(propias: dict[int, Any], del_pdf: Any, r: ResultadoReel, fuente: FuenteCargada,
                        licencia: str) -> dict[int, Any]:
    """Las fotos de la persona mandan en su escena; las del PDF llenan las otras (el cierre nunca lleva)."""
    libres = {i for i, e in enumerate(r.guion["escenas"], start=1) if e["tipo"] != "cierre" and i not in propias}
    paginas = {i: {p} for i, cita in r.citas.items() if (p := fuente.pagina_de(cita.inicio)) is not None}
    return {**{i: FotoDelPdf(f.datos, f.mime, licencia, f.texto_alternativo)
               for i, f in repartir_en_escenas(del_pdf, libres, paginas).items()}, **propias}


async def colocar_fotos_del_reel(ejecucion: Ejecucion, guion: dict, fotos: dict[int, Any]) -> dict:
    """Guarda cada foto, la coloca en su escena (colocar_imagen) y la suma al guion. El cierre nunca lleva foto."""
    escenas = list(guion["escenas"])
    for i, foto in sorted(fotos.items()):
        if i > len(escenas) or escenas[i - 1]["tipo"] == "cierre":
            continue
        referencia = f"foto-{i}"
        try:
            ejecucion.guardar_imagen(referencia, foto.datos, foto.mime)
        except ValueError as exc:
            log.warning("No se guardó la foto de la escena %s: %s", i, exc)
            continue
        await ejecucion.emitir(agente="director_arte", tipo="colocar_imagen", slide=i, payload={
            "campo": "imagen", "referencia": referencia, "licencia": foto.licencia,
            "texto_alternativo": foto.texto_alternativo,
        })
        src = f"/api/runs/{ejecucion.run_id}/imagenes/{referencia}"
        escenas[i - 1] = {**escenas[i - 1], "imagen": {"src": src, "alt": foto.texto_alternativo[:200]}}
    return {**guion, "escenas": escenas}


def es_reel_solo(entrada: dict | None) -> bool:
    """¿La persona pidió «Reel» solo? (con Carrusel + Reel o Póster + Reel, el Reel sale de la pieza aprobada)."""
    pedido = pedido_video(entrada)
    return bool(pedido and pedido.get("principal"))


def payload_run_iniciada(ejecucion: Ejecucion) -> dict:
    """run_iniciada del Reel: multiplataforma; num_slides es el tope de escenas (las reales llegan con sus textos)."""
    fuente = ejecucion.entrada["fuente"]
    publicacion = publicacion_de(ejecucion.entrada)
    return {
        "entrada_ref": ejecucion.run_id,
        "plataforma": "multiplataforma",
        "pieza": "reel",
        "idioma_salida": fuente["idioma_salida"],
        "num_slides": MAX_ESCENAS,
        "verificacion": "verificada",
        "fuente": {"tipo": fuente["tipo"], "atribucion": fuente["atribucion"], "licencia": fuente["licencia"]},
        **({"publicacion": publicacion} if publicacion else {}),
        **marca_reel(ejecucion.entrada),  # reel = principal y el estilo pedido
        **({"marca": ejecucion.marca} if ejecucion.marca else {}),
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
            **({"cita_traducida": r.traducciones[i]} if i in r.traducciones else {}),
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
    from app.runs.orquestador_real import _Cierre, _licencia_de_fotos, _payload_fuente_indexada  # diferido: orquestador_real despacha acá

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
    # c5-8f: las fotos propias se recortan mientras el Director escribe (en otro hilo, sin frenarlo).
    preparando = asyncio.create_task(asyncio.to_thread(fotos_del_reel, ejecucion))
    licencia_fotos = _licencia_de_fotos(ejecucion)
    preparando_pdf = asyncio.create_task(preparar_fotos_del_pdf(ejecucion, fuente, agentes, licencia_fotos))
    try:
        with medidor.etapa("director_reel"):
            r: ResultadoReel = await agentes.dirigir_reel(
                cliente, fuente, idioma=entrada["fuente"]["idioma_salida"], estilo=pedido.get("estilo", "tipografia_cinetica"),
                pista=(pedido.get("musica") or {}).get("pista"), atribucion=f"Fuente: {atribucion}" if atribucion else "",
                publicacion=publicacion_de(entrada),
                al_rol=lambda rol, nota: cola.put_nowait((rol, nota)),
            )
    finally:
        cola.put_nowait(None)
        await emisor
        fotos = await preparando
        with medidor.etapa("fotos_pdf"):  # lo que falte después del Director
            del_pdf = await preparando_pdf
    fotos = sumar_fotos_del_pdf(fotos, del_pdf, r, fuente, licencia_fotos)

    for i, escena in enumerate(r.guion["escenas"], start=1):
        campo = CAMPO_DE_TIPO[escena["tipo"]]
        await ejecucion.emitir(agente="director_creativo", tipo="texto_propuesto", slide=i,
                               payload={"campo": campo, "texto": escena["texto"]})
        await ejecucion.emitir(agente="director_arte", tipo="escribir_texto", slide=i,
                               payload={"campo": campo, "texto": escena["texto"]})
    ejecucion.guion_reel = await colocar_fotos_del_reel(ejecucion, r.guion, fotos)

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
