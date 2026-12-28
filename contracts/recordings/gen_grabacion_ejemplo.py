"""Genera ejemplo_huerta.json: el ejemplo de un toque del formulario (E1).

Un carrusel completo, para quien todavía no subió nada: los agentes lo arman, el redactor se equivoca en una cifra
(12 horas de sol en vez de 6), el revisor la atrapa con la cita del documento, se corrige y queda aprobado.
La fuente es un texto propio. Las citas, la huella y el sello se CALCULAN desde ella, nunca se escriben a mano.

Uso:  python contracts/recordings/gen_grabacion_ejemplo.py
"""

import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
FUENTE_PATH = AQUI / "ejemplo_huerta.fuente.txt"
SALIDA_PATH = AQUI / "ejemplo_huerta.json"
PLANTILLA_ID = "ig_carrusel_pasos_kira_6slides"
FICHA = json.loads((AQUI.parents[1] / "templates" / "catalog" / PLANTILLA_ID / "card.json").read_text(encoding="utf-8"))
RUN_ID = "run_ejemplo_huerta"
INICIO = datetime(2026, 12, 28, 10, 0, 0, tzinfo=timezone(timedelta(hours=-3)))

# Lo que se ve al final en cada slide, en el orden en que se dibuja.
TEXTOS = {
    1: {"titulo": "Tu primera huerta cabe en el balcón", "subtitulo": "Tres plantas y un poco de sol"},
    2: {"titulo": "Empieza con tres plantas", "cuerpo": "Albahaca, menta y tomate cherry: las tres crecen bien en maceta."},
    3: {"numero": "6", "titulo": "horas de sol al día", "cuerpo": "La albahaca necesita al menos 6 horas de sol al día."},
    4: {"titulo": "Riega por la mañana", "cuerpo": "A esa hora el agua se evapora menos y llega mejor a la raíz."},
    5: {"titulo": "Elige una maceta con agujeros", "cta": "Guarda esta guía para el fin de semana"},
}
# El error del redactor en el slide 3, que el revisor atrapa.
MALOS = {"numero": "12", "cuerpo": "La albahaca necesita al menos 12 horas de sol al día."}
# (slide, afirmación, cita literal de la fuente)
AFIRMACIONES = [
    (2, "Albahaca, menta y tomate cherry crecen bien en maceta.",
     "albahaca, menta y tomate cherry. Las tres crecen bien en maceta."),
    (3, "La albahaca necesita al menos 6 horas de sol al día.", "La albahaca necesita al menos 6 horas de sol al día."),
    (4, "Por la mañana el agua se evapora menos y llega mejor a la raíz.",
     "Conviene regar temprano por la mañana. A esa hora el agua se evapora menos y llega mejor a la raíz."),
    (5, "La maceta debe tener agujeros.", "La maceta debe tener agujeros en la base para que salga el agua que sobra."),
]


def fondo_de(slide: int) -> dict:
    """El fondo de la ficha y, en un slide con hueco de foto, su disposición «sin_foto» (como en un carrusel real)."""
    ficha = next(s for s in FICHA["slides"] if s["numero"] == slide)
    payload = {"fondo": {"tipo": "color", "valor": ficha["fondo"]}}
    acomodo = next((c["sin_foto"] for c in ficha["campos"] if c.get("sin_foto")), None)
    if acomodo and slide != 3:  # el 3 usa el molde de la cifra gigante, que no tiene hueco
        payload["disposicion"] = {"id": "sin_foto", "elementos": [
            {"campo": e["campo"].strip("{}"), "y": e["y"], "alto": e["alto"], **({"lineas_max": e["lineas_max"]} if "lineas_max" in e else {})}
            for e in acomodo["elementos"]
        ]}
    return payload


def construir(fuente: str) -> dict:
    """La grabación completa. `pausa` es lo que tarda en llegar cada evento (s): así se sigue con la vista."""
    eventos: list[dict] = []
    reloj = INICIO

    def emitir(agente, tipo, payload, slide=None, causa=None, pausa=1.0) -> int:
        nonlocal reloj
        reloj += timedelta(seconds=pausa if eventos else 0)
        seq = len(eventos) + 1
        eventos.append({
            "version": "0.1", "run_id": RUN_ID, "seq": seq, "timestamp": reloj.isoformat(), "origen": "grabado",
            "agente": agente, "tipo": tipo,
            **({"slide": slide} if slide is not None else {}), **({"causa": causa} if causa is not None else {}),
            "payload": payload,
        })
        return seq

    def cita(fragmento: str) -> dict:
        inicio = fuente.index(fragmento)  # falla si no es literal
        return {"fragmento": fragmento, "inicio": inicio, "fin": inicio + len(fragmento)}

    def verificar(numero: int, afirmacion: str, fragmento: str, slide: int, *, bien: bool, causa=None) -> int:
        return emitir("revisor", "verificacion_fidelidad", {
            "afirmacion_id": f"a{numero}", "afirmacion": afirmacion, "clasificacion": "factual",
            "veredicto": "respaldada" if bien else "contradice", "cita": cita(fragmento),
            "motivo": "Coincide con el documento." if bien else "El documento dice 6 horas, no 12.",
        }, slide, causa, pausa=1.2)

    emitir("sistema", "run_iniciada", {
        "entrada_ref": FUENTE_PATH.name, "plataforma": "instagram", "idioma_salida": "es", "num_slides": 6,
        "verificacion": "verificada",
        "fuente": {"tipo": "documento", "atribucion": "Texto de ejemplo de Fidalia", "licencia": "Propio"},
    })
    emitir("sistema", "fuente_indexada", {
        "num_fragmentos": len([p for p in fuente.split("\n\n") if p.strip()]), "num_caracteres": len(fuente),
        "sha256": hashlib.sha256(fuente.encode("utf-8")).hexdigest(),
    }, pausa=0.6)
    emitir("estratega", "brief_emitido", {
        "angulo": "Una huerta de balcón que cualquiera puede empezar este fin de semana", "tono": "Cercano y práctico",
        "num_slides": 6, "tipo_mensaje": "lista_de_pasos",
        "roles": ["gancho", "segundo_gancho", "desarrollo", "desarrollo", "cierre", "fuentes"],
    }, pausa=1.2)
    variante = FICHA["variantes"][0]
    emitir("director_arte", "plantilla_elegida", {
        "plantilla_id": PLANTILLA_ID, "modo": "auto", "motivo": "Un tema cercano, con una cifra para destacar",
        "confianza": 0.94, "moldes": [{"slide": 3, "molde": "dato"}], "efecto": "inflado", "tamano_letra": "grande",
        "variante": {"id": variante["id"], "reemplazos": variante["reemplazos"]},
    })

    # Slide por slide: se escribe y se dibuja. El 3 sale con el error.
    erradas: dict[str, int] = {}
    for slide, campos in TEXTOS.items():
        for i, (campo, bueno) in enumerate(campos.items()):
            texto = MALOS.get(campo, bueno) if slide == 3 else bueno
            emitir("redactor", "texto_propuesto", {"campo": campo, "texto": texto}, slide, pausa=0.5 if i else 1.0)
        emitir("director_arte", "colocar_fondo", fondo_de(slide), slide, pausa=0.4)
        for campo, bueno in campos.items():
            texto = MALOS.get(campo, bueno) if slide == 3 else bueno
            seq = emitir("director_arte", "escribir_texto", {"campo": campo, "texto": texto}, slide, pausa=0.9)
            if texto != bueno:
                erradas[campo] = seq

    # El revisor compara cada afirmación con el documento y frena la cifra inventada.
    hallazgo = 0
    for n, (slide, afirmacion, fragmento) in enumerate(AFIRMACIONES, start=1):
        if slide != 3:
            verificar(n, afirmacion, fragmento, slide, bien=True)
            continue
        verificar(n, MALOS["cuerpo"], fragmento, slide, bien=False)
        hallazgo = emitir("revisor", "hallazgo_abierto", {
            "hallazgo_id": "h1", "dimension": "fidelidad", "gravedad": "bloqueante",
            "evidencia": f"El documento dice: «{fragmento}»",
            "explicacion": "El slide dice 12 horas y el documento dice 6.",
            "accion": "Usar la cifra del documento.", "responsable": "redactor",
        }, slide, pausa=0.8)
        for campo in MALOS:
            emitir("redactor", "texto_propuesto", {"campo": campo, "texto": TEXTOS[3][campo]}, slide, hallazgo, pausa=1.8)
        for campo, seq in erradas.items():
            emitir("director_arte", "corregir", {
                "motivo": "Reemplaza la cifra inventada por la del documento",
                "operacion_nueva": {"tipo": "escribir_texto", "campo": campo, "texto": TEXTOS[3][campo]},
            }, slide, seq, pausa=1.0)
        verificar(n, afirmacion, fragmento, slide, bien=True)
        emitir("revisor", "hallazgo_corregido", {
            "hallazgo_id": "h1", "resultado": "corregido", "reevaluacion": "La cifra ya es la del documento.",
        }, slide, hallazgo, pausa=0.8)

    sello = {"afirmaciones_respaldadas": len(AFIRMACIONES), "afirmaciones_totales": len(AFIRMACIONES)}
    emitir("sistema", "aprobacion_solicitada", {"estado_revision": "aprobada", "hallazgos_abiertos": 0, "sello": sello})
    emitir("humano", "aprobada", {"decision": "aprobada", "comentario": "Listo para publicar"}, pausa=1.5)
    emitir("sistema", "run_finalizada", {
        "estado_final": "aprobada", "fact_ledger_ref": "ejemplo_huerta#verificacion_fidelidad", "sello": sello,
    }, pausa=0.5)
    return {
        "$comment": "Secuencia grabada (origen 'grabado') del ejemplo de un toque. Generada por gen_grabacion_ejemplo.py; no editar a mano.",
        "version": "0.1",
        "descripcion": "Un carrusel completo sobre una huerta de balcón: el redactor inventa una cifra, el revisor la atrapa con la cita y se corrige.",
        "run_id": RUN_ID, "fuente_ref": FUENTE_PATH.name, "eventos": eventos,
    }


if __name__ == "__main__":
    documento = construir(FUENTE_PATH.read_text(encoding="utf-8"))
    SALIDA_PATH.write_text(json.dumps(documento, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    fin = datetime.fromisoformat(documento["eventos"][-1]["timestamp"])
    print(f"Grabación escrita: {SALIDA_PATH.name} ({len(documento['eventos'])} eventos, {(fin - INICIO).total_seconds():.0f} s)")
