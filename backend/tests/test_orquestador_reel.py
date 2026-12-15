"""Reel solo (PO1-c5, c5-8a): UN Director del Reel, revisor por código, sin la línea del carrusel."""

import asyncio
import json
from pathlib import Path

from app.resolution import cargar_fichas, resolver
from app.runs.orquestador_real import Agentes, ejecutar_run_real
from app.runs.registro import Ejecucion
from app.video.guion import validar_guion
from app.video.reel_auto import guion_del_reel
from app.runs.aprobacion import textos_vigentes
from app.runs.semaforo import informe as semaforo
from tests.test_director_reel import FUENTE, ROLES, TEXTO, ClienteFalso, _respuesta

ENTRADA = json.loads(
    (Path(__file__).resolve().parents[2] / "contracts" / "input" / "examples" / "valido_reel_principal_musica_del_director.json")
    .read_text(encoding="utf-8")
)
ENTRADA.pop("$comment", None)


def _correr(respuesta: str):
    resolucion, motivos = resolver(ENTRADA, cargar_fichas())
    assert motivos == []
    cliente = ClienteFalso([respuesta, respuesta])  # con rojos, el Director recibe una corrección (que no mejora)

    async def dormir(_):
        return None

    async def principal():
        ejecucion = Ejecucion("run_reel1", ENTRADA, resolucion, "real")
        # Todo evento pasa por el validador del contrato al emitirse: si uno no cumpliera, el run quedaría FALLIDO.
        await ejecutar_run_real(ejecucion, FUENTE, cliente, {}, Agentes(dormir=dormir), esperar_aprobacion=False)
        return ejecucion

    return asyncio.run(principal()), cliente


def _de(ejecucion, tipo):
    return [e for e in ejecucion.eventos if e["tipo"] == tipo]


def test_reel_fiel_una_sola_llamada_y_sin_la_linea_del_carrusel():
    e, cliente = _correr(_respuesta())
    assert e.fallo is None and len(cliente.llamadas) == 1
    tipos = [x["tipo"] for x in e.eventos]
    assert tipos[:2] == ["run_iniciada", "fuente_indexada"] and tipos[-2:] == ["aprobacion_solicitada", "run_finalizada"]
    # Nada del carrusel: ni brief, ni plantilla, ni fondos, ni ciclo de corrección.
    assert not {"brief_emitido", "plantilla_elegida", "colocar_fondo", "colocar_imagen", "corregir"} & set(tipos)
    inicio = e.eventos[0]["payload"]
    assert inicio["pieza"] == "reel" and inicio["reel"] == "principal" and inicio["plataforma"] == "multiplataforma"
    assert [x["payload"]["rol"] for x in _de(e, "nota_director")] == ROLES
    # Cada escena viaja con su número en `slide`: portada = titulo, dato/frase = cuerpo, cierre = cta.
    escritas = [(x["slide"], x["payload"]["campo"]) for x in _de(e, "escribir_texto")]
    assert escritas == [(1, "titulo"), (2, "cuerpo"), (3, "cuerpo"), (4, "cta")]
    verifs = _de(e, "verificacion_fidelidad")
    assert [(v["slide"], v["payload"]["veredicto"]) for v in verifs] == [(2, "respaldada"), (3, "respaldada")]
    cita = verifs[0]["payload"]["cita"]
    assert TEXTO[cita["inicio"]:cita["fin"]] == cita["fragmento"]
    assert e.eventos[-1]["payload"]["estado_final"] == "aprobada"
    assert validar_guion(e.guion_reel) == [] and e.guion_reel["estilo"] == ENTRADA["video"]["estilo"]
    # El semáforo: la portada y el cierre no son afirmaciones (como en el póster): todo verde, con visto bueno.
    datos = semaforo(e.eventos)
    assert datos["visto_bueno"] and {s["color"] for s in datos["slides"]} == {"verde"}


def test_una_cifra_que_la_cita_no_trae_abre_hallazgo_y_pide_una_persona():
    escenas = json.loads(_respuesta())["escenas"]
    escenas[2] = {"tipo": "dato", "texto": "La Review dura 4 horas", "destacar": "4 horas", "numero": 4, "unidad": "h",
                  "cita": "dura como máximo cuatro horas"}
    e, _ = _correr(_respuesta(escenas))
    abiertos = _de(e, "hallazgo_abierto")
    assert [(h["slide"], h["payload"]["gravedad"]) for h in abiertos] == [(3, "mayor")]
    assert e.eventos[-1]["payload"]["estado_final"] != "aprobada"


def test_el_reel_automatico_usa_el_guion_del_director_con_las_ediciones():
    e, _ = _correr(_respuesta())
    textos = textos_vigentes(e.eventos)
    assert guion_del_reel(e, textos) == e.guion_reel
    textos[(3, "cuerpo")] = "Scrum vive del empirismo"  # la persona editó la escena 3
    editado = guion_del_reel(e, textos)
    assert editado["escenas"][2]["texto"] == "Scrum vive del empirismo" and "destacar" in editado["escenas"][2]
    textos[(2, "cuerpo")] = "El Daily es corto"  # el dato se quedó sin cifra: pasa a frase y sigue válido
    assert guion_del_reel(e, textos)["escenas"][1]["tipo"] == "frase"
    e.guion_reel = None  # tras un reinicio: lo arma el Director del video
    assert guion_del_reel(e, textos) is None
