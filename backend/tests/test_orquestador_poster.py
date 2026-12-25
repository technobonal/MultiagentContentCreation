"""RM1-d4-b2 · Run real del póster: el Director creativo escribe, el revisor es código y todo evento cumple el contrato."""

import asyncio
import json
from pathlib import Path

import pytest

from app.agentes.director_poster import ROLES_POSTER
from app.fuentes.cargador_fuente import FuenteCargada, fragmentar
from app.resolution import cargar_fichas, resolver
from app.runs.orquestador_real import Agentes, ejecutar_run_real
from app.runs.registro import Ejecucion
from tests.test_director_poster import TEXTO, ClienteFalso, _respuesta

ENTRADA = json.loads(
    (Path(__file__).resolve().parents[2] / "contracts" / "input" / "examples" / "valido_poster_evento.json").read_text(encoding="utf-8")
)
ENTRADA.pop("$comment", None)


def _correr(respuesta: str, entrada: dict | None = None, **agentes):
    entrada = entrada or ENTRADA
    resolucion, motivos = resolver(entrada, cargar_fichas())
    assert motivos == []
    fuente = FuenteCargada("guia.md", TEXTO, "a" * 64, len(TEXTO), fragmentar(TEXTO))

    async def dormir(_):
        return None

    async def principal():
        ejecucion = Ejecucion("run_poster1", entrada, resolucion, "real")
        # Todo evento pasa por el validador del contrato al emitirse: si uno no cumpliera, el run quedaría FALLIDO.
        await ejecutar_run_real(ejecucion, fuente, ClienteFalso([respuesta]), {}, Agentes(dormir=dormir, **agentes),
                                esperar_aprobacion=False)
        return ejecucion

    return asyncio.run(principal())


def _de(ejecucion, tipo):
    return [e for e in ejecucion.eventos if e["tipo"] == tipo]


def test_poster_fiel_recorre_todo_el_flujo_en_verde():
    e = _correr(_respuesta())
    tipos = [x["tipo"] for x in e.eventos]
    assert tipos[:3] == ["run_iniciada", "fuente_indexada", "plantilla_elegida"]
    assert tipos[-2:] == ["aprobacion_solicitada", "run_finalizada"]
    inicio = e.eventos[0]["payload"]
    assert inicio["pieza"] == "poster" and inicio["num_slides"] == 1 and inicio["enlace"] == "https://ejemplo.org/inscripcion"
    # El Director firma sus notas (en el orden de sus especialidades) y sus textos; nadie se hace pasar por él.
    assert [x["payload"]["rol"] for x in _de(e, "nota_director")] == list(ROLES_POSTER)
    assert {x["agente"] for x in _de(e, "texto_propuesto")} == {"director_creativo"}
    escritos = {x["payload"]["campo"]: x["payload"]["texto"] for x in _de(e, "escribir_texto")}
    assert escritos["cuando"] == "Jueves 12 de marzo, 18:00"
    # Solo los datos críticos se verifican, con su cita y posición en la fuente.
    verifs = _de(e, "verificacion_fidelidad")
    assert [v["payload"]["veredicto"] for v in verifs] == ["respaldada", "respaldada"]
    cita = verifs[0]["payload"]["cita"]
    assert TEXTO[cita["inicio"] : cita["fin"]] == cita["fragmento"]
    final = e.eventos[-1]["payload"]
    assert final["estado_final"] == "aprobada" and final["sello"] == e.eventos[-2]["payload"]["sello"]


def test_fecha_cambiada_abre_un_hallazgo_bloqueante_y_pide_una_persona():
    e = _correr(_respuesta(cuando=("Viernes 13 de marzo, 19:00", "el jueves 12 de marzo a las 18:00")))
    verif = _de(e, "verificacion_fidelidad")[0]["payload"]
    assert verif["veredicto"] == "no_respaldada" and verif["cita"]["fragmento"] == "el jueves 12 de marzo a las 18:00"
    hallazgos = [h["payload"] for h in _de(e, "hallazgo_abierto")]
    assert {(h["gravedad"], h["responsable"]) for h in hallazgos} == {("bloqueante", "director_creativo")}
    assert e.eventos[-1]["payload"]["estado_final"] == "requiere_humano"


def test_dato_que_la_fuente_no_trae_sale_en_rojo_en_vez_de_fallar():
    e = _correr(_respuesta(cuando=None))
    hallazgos = [h["payload"] for h in _de(e, "hallazgo_abierto")]
    assert [(h["dimension"], h["gravedad"]) for h in hallazgos] == [("estructura", "bloqueante")]
    assert "cuando" not in {x["payload"]["campo"] for x in _de(e, "escribir_texto")}
    assert e.eventos[-1]["tipo"] == "run_finalizada"


def test_cita_no_literal_queda_no_verificada_sin_hallazgo_y_cifra_libre_inventada_es_mayor():
    e = _correr(_respuesta(donde=("Auditorio Central", "en el gran Auditorio Central"), titulo=("Scrum en 3 horas", None)))
    veredictos = {v["payload"]["afirmacion"]: v["payload"]["veredicto"] for v in _de(e, "verificacion_fidelidad")}
    assert veredictos["Auditorio Central"] == "no_verificada"
    assert veredictos["Scrum en 3 horas"] == "no_respaldada"
    hallazgos = [h["payload"] for h in _de(e, "hallazgo_abierto")]
    assert [(h["gravedad"], h["explicacion"]) for h in hallazgos] == [("mayor", "titulo: la cifra 3 no está en la fuente")]



def test_en_modo_relleno_el_poster_lo_firma_el_director_y_no_se_hace_pasar_por_verificado():
    from app.runs.relleno import construir_guion

    resolucion, _ = resolver(ENTRADA, cargar_fichas())
    guion = construir_guion("run_rell1", ENTRADA, resolucion, "#000000")
    tipos = [p["tipo"] for p in guion]
    assert tipos[:2] == ["run_iniciada", "plantilla_elegida"] and "brief_emitido" not in tipos
    inicio = guion[0]["payload"]
    assert (inicio["pieza"], inicio["plataforma"], inicio["num_slides"]) == ("poster", "multiplataforma", 1)
    assert inicio["enlace"] == "https://ejemplo.org/inscripcion" and inicio["verificacion"] == "sin_fuente_verificada"
    assert [p["payload"]["rol"] for p in guion if p["tipo"] == "nota_director"] == list(ROLES_POSTER)
    assert {p["agente"] for p in guion if p["tipo"] in ("nota_director", "texto_propuesto")} == {"director_creativo"}
    assert guion[-1]["payload"]["estado_final"] == "requiere_humano"


def test_pf1_la_foto_propia_se_coloca_en_el_hueco_del_poster(monkeypatch):
    import io

    from PIL import Image

    from app.agentes.fotos_propias import FotoPropia
    from app.runs import orquestador_real

    salida = io.BytesIO()
    Image.new("RGB", (1080, 360), "teal").save(salida, "JPEG")
    foto = FotoPropia(datos=salida.getvalue(), mime="image/jpeg", texto_alternativo="Foto propia: sala",
                      licencia="Foto propia", disposicion="base")
    monkeypatch.setattr(orquestador_real, "_fotos_propias", lambda ejecucion: {"imagen_evento": foto})
    e = _correr(_respuesta())
    [colocada] = _de(e, "colocar_imagen")
    assert colocada["agente"] == "director_arte" and colocada["slide"] == 1
    assert colocada["payload"]["campo"] == "imagen_evento" and colocada["payload"]["licencia"] == "Foto propia"
    # Con foto, el fondo no lleva la disposición «sin foto»; la foto llega después del arte y antes del revisor.
    [fondo] = _de(e, "colocar_fondo")
    assert "disposicion" not in fondo["payload"]
    tipos = [x["tipo"] for x in e.eventos]
    assert tipos.index("colocar_imagen") < tipos.index("verificacion_fidelidad")
    assert e.eventos[-1]["payload"]["estado_final"] == "aprobada"


@pytest.mark.parametrize("licencia", ["Fotos con permiso", None])
def test_el_poster_usa_la_foto_del_pdf_solo_con_permiso(monkeypatch, licencia):
    import io

    from PIL import Image

    from app import config
    from app.agentes.foto_de_fuente import FotoPreparada

    monkeypatch.setattr(config, "FOTOS_LICENCIA", "")
    salida = io.BytesIO()
    Image.new("RGB", (1080, 360), "teal").save(salida, "JPEG")

    async def preparar(fuente, huecos, **kw):
        return {h.campo: FotoPreparada(salida.getvalue(), "image/jpeg", 2, "Imagen de la página 2 de la fuente") for h in huecos}

    entrada = json.loads(json.dumps(ENTRADA))
    if licencia:
        entrada["fuente"]["licencia_fotos"] = licencia
    e = _correr(_respuesta(), entrada, preparar_fotos=preparar)
    assert e.fallo is None and [x["payload"]["licencia"] for x in _de(e, "colocar_imagen")] == ([licencia] if licencia else [])


def test_pf1_sin_foto_el_poster_usa_la_disposicion_sin_foto():
    e = _correr(_respuesta())
    assert _de(e, "colocar_imagen") == []
    [fondo] = _de(e, "colocar_fondo")
    assert fondo["payload"]["disposicion"]["id"] == "sin_foto"


def test_el_titulo_del_poster_lleva_efecto_de_letra_como_la_portada_del_carrusel():
    """P1 (2026-12-24): plantilla_elegida trae el efecto (en «Automático», el que toque según el run)."""
    from app.resolution import cargar_fichas as fichas
    e = _correr(_respuesta())
    elegida = _de(e, "plantilla_elegida")[0]["payload"]
    ficha = fichas()[elegida["plantilla_id"]]
    assert elegida["efecto"] in {x["id"] for x in ficha["efectos"]}
    assert "Efecto de texto" in elegida["motivo"]


def test_p2_el_efecto_pedido_en_el_formulario_manda_y_ninguno_lo_apaga():
    """P2: `diseno.efecto` del póster cumple el contrato y el orquestador lo respeta."""
    def con(efecto):
        entrada = {**ENTRADA, "diseno": {**ENTRADA["diseno"], "efecto": efecto}}
        return _de(_correr(_respuesta(), entrada), "plantilla_elegida")[0]["payload"]
    assert con("peluche")["efecto"] == "peluche"
    assert "efecto" not in con("ninguno") or con("ninguno")["efecto"] is None


def test_los_posters_marcan_el_titulo_y_en_fondo_claro_no_ofrecen_neon_ni_galaxia():
    """P1: los 18 pósters de siempre; P3 suma los del estilo del carrusel (Kira, Cápsula, Collage y Neo-brutalista: fondo claro, sin neón ni galaxia)."""
    raiz = Path(__file__).resolve().parents[2] / "templates" / "catalog"
    posters = sorted(raiz.glob("poster_*"))
    assert len(posters) == 39
    for d in posters:
        svg = (d / "template.svg").read_text(encoding="utf-8")
        card = json.loads((d / "card.json").read_text(encoding="utf-8"))
        assert svg.count('data-efecto-texto="portada"') == 1, d.name
        assert all(f"--ef-{k}:#" in svg for k in ("tinta", "sombra", "acento", "sobre", "corte")), d.name
        ids = {x["id"] for x in card["efectos"]}
        assert "peluche" in ids and (not {"neon", "galaxia"} & ids) == any(e in d.name for e in ("editorial", "kira", "capsula", "collage", "neobrutal")), d.name


@pytest.mark.parametrize("estilo", ["kira", "manga", "y2k", "bento", "capsula", "collage", "neobrutal"])
def test_p3_los_posters_con_diseno_de_carrusel_tienen_los_campos_de_su_tipo_y_los_limites_iguales_en_ficha_y_svg(estilo):
    """P3: misma ficha que el geométrico del tipo (el redactor y el revisor no cambian) y el SVG usa esos límites."""
    import re
    raiz = Path(__file__).resolve().parents[2] / "templates" / "catalog"
    for tipo in ("evento", "promo", "mensaje"):
        kira = json.loads((raiz / f"poster_{tipo}_{estilo}_4x5" / "card.json").read_text(encoding="utf-8"))
        geo = json.loads((raiz / f"poster_{tipo}_geometrico_4x5" / "card.json").read_text(encoding="utf-8"))
        assert kira["tipo_mensaje"] == geo["tipo_mensaje"] and estilo in kira["etiquetas"]
        campos = kira["slides"][0]["campos"]
        assert [c["nombre"] for c in campos] == [c["nombre"] for c in geo["slides"][0]["campos"]]
        svg = (raiz / f"poster_{tipo}_{estilo}_4x5" / "template.svg").read_text(encoding="utf-8")
        for c in campos:
            if c["tipo"] != "texto":
                continue
            m = re.search(r'data-campo="' + re.escape(c["nombre"]) + r'" data-lineas-max="(\d+)" data-fuente-min="(\d+)"', svg)
            assert m and (int(m[1]), int(m[2])) == (c["lineas_max"], c["tamano_fuente_min"]), (tipo, c["nombre"])
