"""Genera la secuencia grabada poster_evento.json (RM1-d4-b3) a partir de su fuente.

La escena: el Director creativo piensa el póster desde sus seis especialidades, escribe los
textos (libres los creativos, literales la fecha y el lugar), el revisor por código verifica
los dos datos críticos con su cita y una persona aprueba. Un solo agente firma la pieza.

Las posiciones de las citas y la huella de la fuente se CALCULAN desde el texto real.

Uso:  python contracts/recordings/gen_grabacion_poster.py
"""

import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path

AQUI = Path(__file__).resolve().parent
FUENTE_PATH = AQUI / "poster_evento.fuente.txt"
SALIDA_PATH = AQUI / "poster_evento.json"
FUENTE = FUENTE_PATH.read_text(encoding="utf-8")

ZONA = timezone(timedelta(hours=-3))
INICIO = datetime(2026, 12, 14, 18, 0, 0, tzinfo=ZONA)
RUN_ID = "run_poster_evento"
PLANTILLA_ID = "poster_evento_4x5"
ATRIBUCION = "Texto de ejemplo escrito para pruebas"
LICENCIA = "Propio (uso libre en el proyecto)"

# Las seis especialidades del Director, en el orden de ROLES_POSTER (backend/app/agentes/director_poster.py).
NOTAS = [
    ("mensaje", "Un solo mensaje: hay un taller gratuito de Scrum para equipos que empiezan."),
    ("redaccion", "Título corto y con verbo; la bajada cuenta para quién es."),
    ("datos", "Fecha, hora y lugar copiados tal cual de la fuente, con su cita."),
    ("jerarquia", "Primero el título, después cuándo y dónde; el QR cierra la lectura."),
    ("plataforma", "4:5 que funciona en feed, impreso y en pantalla."),
    ("accesibilidad", "Texto claro sobre fondo oscuro y el dato clave nunca solo en color."),
]

_eventos: list[dict] = []


def cita(fragmento: str) -> dict:
    """Cita literal con su posición exacta; falla si el fragmento no está en la fuente."""
    inicio = FUENTE.index(fragmento)
    return {"fragmento": fragmento, "inicio": inicio, "fin": inicio + len(fragmento)}


def emitir(agente: str, tipo: str, payload: dict, slide: int | None = None) -> int:
    """Agrega un evento con el sobre común (origen grabado, 2 s entre eventos) y devuelve su seq."""
    seq = len(_eventos) + 1
    evento = {
        "version": "0.1", "run_id": RUN_ID, "seq": seq,
        "timestamp": (INICIO + timedelta(seconds=2 * (seq - 1))).isoformat(),
        "origen": "grabado", "agente": agente, "tipo": tipo,
    }
    if slide is not None:
        evento["slide"] = slide
    evento["payload"] = payload
    _eventos.append(evento)
    return seq


def construir() -> dict:
    """Arma la secuencia completa del póster y devuelve el documento de la grabación."""
    frag_cuando = "el jueves 12 de marzo a las 18:00"
    frag_donde = "en el Auditorio Central de la Biblioteca Municipal"
    textos = {
        "tipo_evento": "Taller gratuito",
        "titulo": "Empezá a trabajar con Scrum",
        "cuando": "Jueves 12 de marzo, 18:00",
        "donde": "Auditorio Central, Biblioteca Municipal",
        "quien": "Con Laura Méndez, Scrum Master",
        "cta": "Inscribite: cupos limitados",
    }

    emitir("sistema", "run_iniciada", {
        "entrada_ref": RUN_ID, "plataforma": "multiplataforma", "pieza": "poster", "idioma_salida": "es",
        "num_slides": 1, "verificacion": "verificada",
        "fuente": {"tipo": "documento", "atribucion": ATRIBUCION, "licencia": LICENCIA},
        "enlace": "https://ejemplo.org/inscripcion",
    })
    emitir("sistema", "fuente_indexada", {
        "num_fragmentos": len([p for p in FUENTE.split("\n\n") if p.strip()]),
        "num_caracteres": len(FUENTE),
        "sha256": hashlib.sha256(FUENTE.encode("utf-8")).hexdigest(),
    })
    emitir("director_arte", "plantilla_elegida", {
        "plantilla_id": PLANTILLA_ID, "modo": "fijo",
        "motivo": "Se respetó la plantilla fijada por el usuario", "confianza": 1.0,
    })
    for rol, nota in NOTAS:
        emitir("director_creativo", "nota_director", {"rol": rol, "nota": nota})
    for campo, texto in textos.items():
        emitir("director_creativo", "texto_propuesto", {"campo": campo, "texto": texto}, slide=1)

    # El Director de arte compone la página: fondo, textos del Director y los valores que dio el usuario.
    emitir("director_arte", "colocar_fondo", {"fondo": {"tipo": "color", "valor": "#0F172A"}}, slide=1)
    for campo, texto in [*textos.items(), ("fuente_atribucion", ATRIBUCION), ("fuente_licencia", LICENCIA)]:
        emitir("director_arte", "escribir_texto", {"campo": campo, "texto": texto}, slide=1)

    # El revisor (código) verifica solo los datos críticos, cada uno con su cita literal.
    for n, (campo, fragmento) in enumerate([("cuando", frag_cuando), ("donde", frag_donde)], start=1):
        emitir("revisor", "verificacion_fidelidad", {
            "afirmacion_id": f"a{n}", "afirmacion": textos[campo], "clasificacion": "factual",
            "veredicto": "respaldada", "cita": cita(fragmento), "motivo": "El dato coincide con la cita de la fuente.",
        }, slide=1)

    sello = {"afirmaciones_respaldadas": 2, "afirmaciones_totales": 2}
    emitir("sistema", "aprobacion_solicitada", {"estado_revision": "aprobada", "hallazgos_abiertos": 0, "sello": sello})
    emitir("humano", "aprobada", {"decision": "aprobada", "comentario": "Listo para imprimir y publicar"})
    emitir("sistema", "run_finalizada", {
        "estado_final": "aprobada", "fact_ledger_ref": "poster_evento#verificacion_fidelidad", "sello": sello,
    })
    return {
        "$comment": "Secuencia grabada (origen 'grabado') del póster de evento. Generada por gen_grabacion_poster.py; no editar a mano.",
        "version": "0.1",
        "descripcion": "Un póster de evento que firma el Director creativo: fecha y lugar verificados con su cita y aprobación humana.",
        "run_id": RUN_ID,
        "fuente_ref": FUENTE_PATH.name,
        "eventos": _eventos,
    }


def main() -> None:
    """Escribe el JSON de la grabación junto a la fuente."""
    documento = construir()
    SALIDA_PATH.write_text(json.dumps(documento, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Grabación escrita: {SALIDA_PATH} ({len(documento['eventos'])} eventos)")


if __name__ == "__main__":
    main()
