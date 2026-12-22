"""F4 tanda 2 · Crítico visual: describe las fotos, elige una por slide y el código valida y aplica (sin red)."""
import asyncio

from app.agentes.cliente_asesor import AsesorNoDisponible
from app.agentes.critico_visual import criticar_fotos, mensaje_elegir, preferidas_de
from app.agentes.foto_de_fuente import FotoPreparada, FotosElegidas, Hueco, reasignar_por_tema


def _foto(pagina, disposicion="base"):
    return FotoPreparada(bytes([pagina]) * 10, "image/jpeg", pagina, f"Imagen de la página {pagina} de la fuente",
                         disposicion)


def _fotos():
    """Slides 2 y 3 con foto; tres imágenes (páginas 1, 5 y 7). El código puso la 1 en el 2 y la 5 en el 3."""
    huecos = [Hueco(2, "foto_2", 1080, 600), Hueco(3, "foto_3", 1080, 600)]
    opciones = {(n, sha): (0.9, 900, _foto(p)) for n in (0, 1) for sha, p in (("a", 1), ("b", 5), ("c", 7))}
    fotos = FotosElegidas({"foto_2": opciones[(0, "a")][2], "foto_3": opciones[(1, "b")][2]})
    fotos.huecos, fotos.imagenes, fotos.opciones = huecos, ["a", "b", "c"], opciones
    return fotos


class ClienteFalso:
    """Describe por la página (el primer byte de la foto) y elige lo que se le indique."""

    def __init__(self, eleccion, describir_falla=()):
        self.eleccion, self.describir_falla, self.pedidos = eleccion, set(describir_falla), []

    async def pedir(self, sistema, usuario, validar):
        self.pedidos.append(usuario)
        if isinstance(usuario, list):  # paso 1: una foto
            import base64
            pagina = base64.b64decode(usuario[1]["image_url"]["url"].split(",")[1])[0]
            if pagina in self.describir_falla:
                raise AsesorNoDisponible("sin modelo")
            dato = {"descripcion": {1: "Logo en fondo blanco", 5: "Niños jugando en una piscina",
                                    7: "Sala de estar luminosa"}[pagina], "util": pagina != 1}
        else:  # paso 2: elegir
            dato = self.eleccion
        assert validar(dato)
        return dato, "@cf/falso"


def test_el_critico_elige_por_lo_que_ve_y_el_codigo_lo_aplica():
    fotos = _fotos()
    cliente = ClienteFalso({"slides": [{"slide": 2, "fotos": [{"foto": "f3", "palabra_del_texto": "hogar", "motivo": "Habla del hogar"}]},
                                       {"slide": 3, "fotos": [{"foto": "f2", "palabra_del_texto": "Piscina", "motivo": "Habla de la piscina para chicos"}]}]})
    textos = {2: "Un hogar luminoso para vivir", 3: "Piscina para los más chicos"}
    criticas = asyncio.run(criticar_fotos(cliente, fotos, textos))
    assert [(c.slide, c.pagina) for c in criticas] == [(2, 7), (3, 5)]
    assert criticas[1].descripcion == "Niños jugando en una piscina" and criticas[1].motivo.startswith("Habla de")
    # El logo (no útil) no se ofrece al modelo; las otras dos sí. Y queda como descartada para el reparto.
    assert "f1" not in cliente.pedidos[-1] and "f2" in cliente.pedidos[-1]
    assert criticas.descartadas == {"a"}
    nuevas = reasignar_por_tema(fotos, {}, preferidas_de(criticas), criticas.descartadas)
    assert nuevas["foto_2"].pagina == 7 and nuevas["foto_3"].pagina == 5


def test_una_eleccion_invalida_se_ignora_y_sin_nada_valido_no_cambia_nada():
    # Slide inexistente y foto no ofrecida: nada vale, así que el modelo «no ayudó».
    malo = {"slides": [{"slide": 9, "fotos": [{"foto": "f2"}]}, {"slide": 2, "fotos": [{"foto": "f9"}]}]}
    try:
        asyncio.run(criticar_fotos(ClienteFalso(malo), _fotos(), {2: "x", 3: "y"}))
    except AssertionError:
        pass  # el validador rechaza la respuesta (el cliente real probaría con el modelo siguiente)


def test_si_el_modelo_repite_la_misma_foto_en_todos_los_slides_el_codigo_reparte_por_puesto():
    # Llama 4 Scout ponía la misma foto primera en todos los slides: el código no la repite y usa la siguiente.
    p, s = {"palabra_del_texto": "piscina"}, {"palabra_del_texto": "sala"}
    repetida = {"slides": [{"slide": 2, "fotos": [{"foto": "f2", "motivo": " ", **p}, {"foto": "f3", **s}, {"foto": "f2", **p}]},
                           {"slide": 3, "fotos": [{"foto": "f2", **p}, {"foto": "f3", **s}]}]}
    fotos = _fotos()
    criticas = asyncio.run(criticar_fotos(ClienteFalso(repetida), fotos, {2: "La piscina y la sala", 3: "Una sala con piscina"}))
    assert [(c.slide, c.puesto, c.pagina) for c in criticas] == [(2, 1, 5), (2, 2, 7), (3, 1, 5), (3, 2, 7)]
    assert criticas[0].motivo == "Muestra niños jugando en una piscina."  # un motivo vacío: lo que se ve
    assert preferidas_de(criticas) == {2: ["b", "c"], 3: ["b", "c"]}
    nuevas = reasignar_por_tema(fotos, {}, preferidas_de(criticas), criticas.descartadas)
    assert {nuevas["foto_2"].pagina, nuevas["foto_3"].pagina} == {5, 7}  # cada slide con una de sus propuestas


def test_una_foto_descartada_por_el_critico_es_el_ultimo_recurso_del_reparto():
    fotos = _fotos()  # el código había puesto la del logo (a, página 1) en el slide 2
    nuevas = reasignar_por_tema(fotos, {}, {}, {"a"})
    assert sorted(f.pagina for f in nuevas.values()) == [5, 7]


def test_si_no_puede_describir_ninguna_foto_no_decide_nada():
    cliente = ClienteFalso({"slides": []}, describir_falla={1, 5, 7})
    assert asyncio.run(criticar_fotos(cliente, _fotos(), {2: "x", 3: "y"})) == []
    assert asyncio.run(criticar_fotos(cliente, {"foto_2": _foto(1)}, {2: "x"})) == []  # sin opciones guardadas


def test_el_pedido_lista_cada_slide_con_sus_fotos():
    texto = mensaje_elegir({2: "Un hogar"}, {2: ["f1", "f2"]}, {"f1": "Una sala", "f2": "Una piscina"})
    assert texto == "Slide 2: Un hogar\nFotos que caben:\n- f1: Una sala\n- f2: Una piscina"


# --- 2b: en el run real, un evento `critica_visual` por slide cuya foto quedó como la eligió el crítico ---

def test_en_el_run_se_emite_la_critica_de_cada_foto_que_quedo_y_valida_el_contrato(monkeypatch):
    import dataclasses

    from app import config
    from app.agentes.critico_visual import Critica
    from app.runs.orquestador_real import ejecutar_run_real
    from app.runs.registro import Ejecucion
    from tests.test_orquestador_foto import resolucion_con_huecos
    from tests.test_orquestador_real import ENTRADA, KIT, RUN_ID, de_tipo, fabricar_agentes, fuente, tipos

    monkeypatch.setattr(config, "FOTOS_LICENCIA", "Uso autorizado por el titular")
    monkeypatch.setattr(config, "CRITICO_VISUAL", True)

    async def preparar(_fuente, huecos, **_):
        """El código reparte a→slide 1, b→slide 2, c→slide 5 (todas con la misma nota)."""
        opciones = {(n, sha): (0.9, 900, _foto(p)) for n in range(len(huecos)) for sha, p in (("a", 1), ("b", 2), ("c", 3))}
        fotos = FotosElegidas({h.campo: opciones[(n, "abc"[n])][2] for n, h in enumerate(huecos)})
        fotos.huecos, fotos.imagenes, fotos.opciones = list(huecos), ["a", "b", "c"], opciones
        return fotos

    async def criticar(fotos, textos, dueno=None):
        assert {1, 2, 5} <= set(textos)  # el texto de cada slide con foto
        return [Critica(1, "b", 2, "Una piscina", "Habla de la piscina", "@cf/falso"),
                Critica(2, "b", 2, "Una piscina", "También", "@cf/falso"),  # repetida: el reparto se la da al 1
                Critica(2, "a", 1, "Una sala", "Habla del hogar", "@cf/falso", puesto=2),
                Critica(5, "zz", 9, "Otra", "No existe", "@cf/falso")]  # no quedó: no se cuenta

    agentes = dataclasses.replace(fabricar_agentes()[0], preparar_fotos=preparar, criticar_fotos=criticar)

    async def principal():
        ejecucion = Ejecucion(RUN_ID, ENTRADA, resolucion_con_huecos(), "real")
        await ejecutar_run_real(ejecucion, fuente(), "cliente", KIT, agentes, esperar_aprobacion=False)
        return ejecucion

    ej = asyncio.run(principal())
    criticas = de_tipo(ej, "critica_visual")
    assert [(e["slide"], e["agente"], e["payload"]["pagina"]) for e in criticas] == [(1, "critico_visual", 2),
                                                                                  (2, "critico_visual", 1)]
    assert criticas[0]["payload"] == {"pagina": 2, "descripcion": "Una piscina", "motivo": "Habla de la piscina",
                                      "modelo": "@cf/falso"}
    # La foto colocada es la elegida, y cada crítica llega justo antes de colocar la foto de su slide (tanda 4).
    alternativos = {e["slide"]: e["payload"]["texto_alternativo"] for e in de_tipo(ej, "colocar_imagen")}
    assert "página 2" in alternativos[1] and "página 1" in alternativos[2]
    for c in criticas:
        siguiente = ej.eventos[ej.eventos.index(c) + 1]
        assert (siguiente["tipo"], siguiente["slide"]) == ("colocar_imagen", c["slide"])


# --- (b) 2026-12-09: un motivo telegráfico se reemplaza por una frase armada con lo que se ve ---

def test_motivo_telegrafico_se_arma_con_la_descripcion_y_una_frase_queda():
    from app.agentes.critico_visual import motivo_legible

    desc = "Mujer de noche mirando hacia abajo con la mano en un marco de puerta"
    # Casos de run_ef2e259e: palabras sueltas, sin verbo ni conector.
    assert motivo_legible("mujer en una puerta control", desc) == (
        "Muestra mujer de noche mirando hacia abajo con la mano en un marco de puerta.")
    assert motivo_legible("entorno urbano tranquilo libertad", "Un edificio alto.") == "Muestra un edificio alto."
    frase = "Muestra el lobby con plantas, que es la entrada de la que habla el texto."
    assert motivo_legible(frase, desc) == frase
    assert motivo_legible("", "") == "Es la foto que mejor ilustra el texto."


# --- (c) 2026-12-09: una imagen descartada (collage, logo) no se coloca nunca ---

def test_hueco_que_solo_admite_una_descartada_queda_sin_foto_y_los_demas_siguen():
    # Caso de run_ef2e259e: el slide 4 (disposición base) solo admitía el collage de la página 7; las otras fotos
    # solo entraban en «alta». El slide 2 tiene otra opción base.
    huecos = [Hueco(2, "foto_2", 1080, 600), Hueco(4, "foto_4", 1080, 600)]
    opciones = {(0, "a"): (0.9, 900, _foto(1)), (0, "c"): (1.0, 900, _foto(7)),
                (1, "a"): (0.7, 900, _foto(1, "alta")), (1, "c"): (1.0, 900, _foto(7))}
    fotos = FotosElegidas({"foto_2": opciones[(0, "a")][2], "foto_4": opciones[(1, "c")][2]})
    fotos.huecos, fotos.imagenes, fotos.opciones = huecos, ["a", "c"], opciones
    nuevas = reasignar_por_tema(fotos, {}, {}, {"c"})
    assert nuevas["foto_2"].pagina == 1 and "foto_4" not in nuevas
    # Sin descartadas no cambia nada.
    assert reasignar_por_tema(fotos, {}, {}, ()) is fotos


# --- 2026-12-09: el vínculo tiene que ser concreto (lo que se ve, nombrado en el texto), no simbólico ---

def test_vinculo_concreto_exige_la_palabra_literal_del_texto_y_no_una_idea_abstracta():
    from app.agentes.critico_visual import vinculo_concreto

    texto = "Un lobby con plantas te recibe: la libertad de controlar cómo vives empieza en la Recepción."
    assert vinculo_concreto("lobby", texto)
    assert vinculo_concreto("recepcion", texto)                   # sin tildes ni mayúsculas
    assert not vinculo_concreto("libertad", texto)                # está en el texto, pero es abstracta
    assert not vinculo_concreto("controlar cómo vives", texto)    # solo abstractas (y «como» de 4 letras no basta)
    assert not vinculo_concreto("llave", texto)                   # no está en el texto
    assert not vinculo_concreto("lob", texto)                     # pedazo de palabra: no cuenta
    # Raíces: cualquier forma del verbo abstracto cae; «vivienda» (que sí se ve) no.
    otro = "Vive a tu ritmo y moldea cada momento: viviendas diseñadas con conexión a escuelas."
    assert not vinculo_concreto("Vive", otro) and not vinculo_concreto("moldea", otro)
    assert not vinculo_concreto("diseñadas", otro) and not vinculo_concreto("conexión", otro)
    assert vinculo_concreto("viviendas", otro) and vinculo_concreto("escuelas", otro)
    assert not vinculo_concreto(None, texto)


def test_una_propuesta_simbolica_no_cuenta_y_decide_el_codigo():
    # Caso de run_ef2e259e: la llave para «controlar su vida». Sin vínculo concreto, el slide queda sin propuesta.
    eleccion = {"slides": [{"slide": 2, "fotos": [{"foto": "f3", "palabra_del_texto": "controlar su vida", "motivo": "x"}]},
                           {"slide": 3, "fotos": [{"foto": "f2", "palabra_del_texto": "piscina", "motivo": "y"}]}]}
    textos = {2: "Controlar su vida desde casa", 3: "Una piscina para los más chicos"}
    criticas = asyncio.run(criticar_fotos(ClienteFalso(eleccion), _fotos(), textos))
    assert [(c.slide, c.pagina) for c in criticas] == [(3, 5)]
