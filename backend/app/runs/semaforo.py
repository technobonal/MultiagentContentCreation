"""Semáforo de aprobación: verde o rojo por slide, calculado por código a partir de los eventos. Nunca por un LLM.

Un slide está en rojo si tiene un hallazgo mayor o bloqueante abierto, una frase «no verificada» (sin cita
literal), texto del redactor sin ningún veredicto sobre su versión actual, una edición a mano todavía sin
re-verificar, una alerta del asesor sobre su texto actual o una del crítico visual sobre el slide armado (F4). Las alertas se acumulan: volver a preguntarle y que
no repita una no la quita (si no, bastaría con insistir). Solo hay visto bueno si todo está en verde. Verde significa que pasó estos controles, no que el
texto sea verdad: el revisor puede equivocarse.

Una `editada` emitida (A5) cuenta como un cambio de texto: caducan los veredictos anteriores y, si la persona
pidió re-verificar, los veredictos nuevos (posteriores) deciden el color. Solo las ediciones de una decisión
TODAVÍA no emitida (parámetro `ediciones`) se marcan «sin re-verificar», porque esas se aplican al aprobar.

Póster (pedido de Frank): su revisor solo verifica los datos críticos (fecha, lugar, oferta) y las cifras de los
textos libres, y solo emite algo cuando hay uno de esos datos o un problema. Sin veredictos no es «sin revisar»:
no había nada que verificar, y el póster sale en verde con una nota que lo explica (`nada_que_verificar`).
"""

from collections.abc import Mapping, Sequence
from typing import Any

from app.runs.sello import GRAVEDADES_QUE_BLOQUEAN, hallazgos_abiertos


NOMBRE_DIBUJO = {"texto_sobre_foto": "texto sobre la foto", "texto_cortado": "texto cortado",
                 "fuera_del_slide": "fuera del slide"}

NOMBRE_PROBLEMA = {"recorte": "recorte", "texto_tapa": "el texto tapa la foto", "desentona": "la foto desentona",
                   "calidad": "calidad de la foto"}


def informe(eventos: Sequence[Mapping[str, Any]], ediciones: Sequence[Any] = ()) -> dict:
    """{"visto_bueno", "generales": [motivo], "slides": [{"slide", "color", "motivos", "avisos"}], "asesor"}.

    "asesor" es None si no se le consultó; si no, lo que informó la última consulta.

    `ediciones` son las de una decisión todavía no emitida (con .slide y .campo).
    """
    slides: set[int] = set()
    del_redactor: set[int] = set()
    # Último cambio de texto por slide: cuenta tanto `escribir_texto` como una `editada` a mano (A5).
    ultimo_cambio: dict[int, int] = {}
    foto_cambio: dict[int, int] = {}  # última foto colocada por slide (cambia el dibujo, no el texto)
    verificaciones: list[Mapping[str, Any]] = []
    ultimo_control: dict[int, Mapping[str, Any]] = {}  # control del slide terminado más reciente de cada slide
    abiertos_por_id: dict[str, Mapping[str, Any]] = {}
    # Solo las ediciones de una decisión sin emitir: se aplican al aprobar y no se re-verifican.
    editados: list[tuple[int, str]] = [(e.slide, e.campo) for e in ediciones]
    generales: list[str] = []
    # El póster y el Reel solo (c5-8a) no exigen un veredicto por slide (ver el docstring del módulo): su gancho y su
    # cierre no son afirmaciones; lo que sí afirman (datos, cifras) se verifica y abre hallazgos igual.
    poster = False
    consultas: list[Mapping[str, Any]] = []
    revisiones: list[Mapping[str, Any]] = []  # del crítico visual (F4 tanda 3)
    # Por campo: último cambio y texto vigente. Sirven para que una alerta caduque solo si se reescribió SU campo.
    cambio_campo: dict[tuple[int, str], int] = {}
    texto_campo: dict[tuple[int, str], str] = {}
    # Campo donde estaba la frase de cada alerta al momento de la consulta: (seq de la consulta, índice) -> campo.
    campo_alerta: dict[tuple[int, int], str] = {}

    for e in eventos:
        tipo, slide, payload = e.get("tipo"), e.get("slide"), e.get("payload", {})
        if isinstance(slide, int):
            slides.add(slide)
        if tipo == "run_iniciada":
            poster = payload.get("pieza") in ("poster", "reel")
        if tipo == "run_iniciada" and payload.get("verificacion") == "sin_fuente_verificada":
            generales.append("No hay una fuente verificada: nada se comprobó contra un documento.")
        elif tipo == "texto_propuesto":
            del_redactor.add(slide)
        elif tipo in ("escribir_texto", "editada"):  # ambos reescriben el texto del slide
            ultimo_cambio[slide] = e["seq"]
            campo = payload.get("campo")
            if isinstance(campo, str):
                cambio_campo[(slide, campo)] = e["seq"]
                texto_campo[(slide, campo)] = payload.get("texto" if tipo == "escribir_texto" else "texto_despues", "")
        elif tipo == "colocar_imagen" and isinstance(slide, int):
            foto_cambio[slide] = e["seq"]
        elif tipo == "verificacion_fidelidad":
            verificaciones.append(e)
        elif tipo == "hallazgo_abierto":
            abiertos_por_id[payload["hallazgo_id"]] = e
        elif tipo == "revision_visual":
            revisiones.append(e)
        elif tipo == "control_dibujo":
            for n in payload["slides"]:
                ultimo_control[n] = e
        elif tipo == "asesoria":
            consultas.append(e)
            for i, alerta in enumerate(payload.get("alertas", [])):
                frase = str(alerta.get("frase", "")).strip()
                for (s, c), texto in texto_campo.items():
                    if s == alerta.get("slide") and frase and frase in texto:
                        campo_alerta[(e["seq"], i)] = c
                        break

    if not del_redactor:
        generales.append("No hay textos del redactor que se hayan podido verificar.")

    motivos: dict[int, list[str]] = {n: [] for n in slides}
    avisos: dict[int, list[str]] = {n: [] for n in slides}

    # Solo valen los veredictos posteriores al último cambio: los de un texto ya reescrito o editado no cuentan.
    # Y de cada frase manda el ÚLTIMO (UX4-3, como en el sello): si se re-revisó, el veredicto anterior no pesa ni se repite.
    # La clave es el texto de la frase: la re-revisión vuelve a numerar y `afirmacion_id` no sirve entre rondas.
    vigentes: dict[int, dict[str, Mapping[str, Any]]] = {}
    for v in verificaciones:
        if v["seq"] > ultimo_cambio.get(v.get("slide"), 0):
            vigentes.setdefault(v.get("slide"), {})[v["payload"]["afirmacion"]] = v["payload"]
    for n in sorted(del_redactor):
        motivos.setdefault(n, [])
        if not vigentes.get(n) and not poster:
            motivos[n].append("Su texto actual no tiene ningún veredicto del revisor.")
        for v in vigentes.get(n, {}).values():
            if v["veredicto"] == "no_verificada":
                motivos[n].append(f"No verificada (sin cita literal de la fuente): «{v['afirmacion']}»")

    for ident in hallazgos_abiertos(eventos):
        e = abiertos_por_id.get(ident)
        if e is None:
            continue
        p, slide = e["payload"], e.get("slide")
        texto = f"Hallazgo {ident} ({p['gravedad']}): {p['evidencia']}"
        if p["gravedad"] not in GRAVEDADES_QUE_BLOQUEAN:
            avisos.setdefault(slide, []).append(texto)
        elif isinstance(slide, int):
            motivos.setdefault(slide, []).append(texto)
        else:
            generales.append(texto)

    for consulta in consultas:
        for i, alerta in enumerate(consulta["payload"]["alertas"]):
            n = alerta["slide"]
            motivo = f"Alerta del asesor: «{alerta['frase']}» — {alerta['explicacion']} (sugiere {alerta['sugerencia']})"
            # Deja de valer solo si se reescribió o editó DESPUÉS del consejo el campo donde estaba la frase.
            # Si no se sabe en qué campo estaba, vale el criterio prudente de antes: cualquier cambio del slide.
            campo = campo_alerta.get((consulta["seq"], i))
            cambio = cambio_campo.get((n, campo), 0) if campo is not None else ultimo_cambio.get(n, 0)
            if consulta["seq"] > cambio and motivo not in motivos.setdefault(n, []):
                motivos[n].append(motivo)

    # Alertas del crítico visual sobre el slide armado: dejan de valer si después se reescribió o editó ese slide
    # (el texto que tapaba pudo cambiar); la foto no cambia, así que un recorte se queda hasta decidir.
    for revision in revisiones:
        for alerta in revision["payload"]["alertas"]:
            n = alerta["slide"]
            motivo = f"Alerta del crítico visual ({NOMBRE_PROBLEMA.get(alerta['tipo'], alerta['tipo'])}): {alerta['explicacion']}"
            if revision["seq"] > ultimo_cambio.get(n, 0) and motivo not in motivos.setdefault(n, []):
                motivos[n].append(motivo)

    # Control del slide terminado: vale el último de cada slide, y solo si nada cambió en él después (el lienzo
    # vuelve a medir al repintar). Un slide arreglado vuelve a verde con el control nuevo.
    for n, control in ultimo_control.items():
        if control["seq"] < max(ultimo_cambio.get(n, 0), foto_cambio.get(n, 0)):
            continue
        for p in control["payload"]["problemas"]:
            if p["slide"] == n:
                motivo = f"Dibujo ({NOMBRE_DIBUJO[p['tipo']]}, «{p['campo']}»): {p['explicacion']}"
                if motivo not in motivos.setdefault(n, []):
                    motivos[n].append(motivo)

    for slide, campo in editados:
        motivos.setdefault(slide, []).append(f"Editaste «{campo}» a mano: no se vuelve a verificar contra la fuente.")

    filas = [
        {"slide": n, "color": "rojo" if motivos.get(n) else "verde",
         "motivos": motivos.get(n, []), "avisos": avisos.get(n, [])}
        for n in sorted(set(motivos) | {s for s in avisos if isinstance(s, int)})
    ]
    # Póster sin datos críticos ni cifras inventadas: nada que corregir (no es un hueco de la revisión).
    nada_que_verificar = poster and not verificaciones and not abiertos_por_id and not generales
    return {
        "visto_bueno": not generales and all(f["color"] == "verde" for f in filas),
        "generales": generales,
        "nada_que_verificar": nada_que_verificar,
        "slides": filas,
        "asesor": None if not consultas else {
            "consultas": len(consultas),
            **{k: consultas[-1]["payload"][k] for k in ("modelo", "frases_revisadas", "frases_totales")},
        },
        "critico_visual": None if not revisiones else {
            "revisiones": len(revisiones),
            **{k: revisiones[-1]["payload"][k] for k in ("modelo", "slides_revisados")},
        },
    }
