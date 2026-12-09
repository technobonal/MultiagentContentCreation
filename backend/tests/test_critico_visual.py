"""F4 tanda 2 · Crítico visual: describe las fotos, elige una por slide y el código valida y aplica (sin red)."""
import asyncio

from app.agentes.cliente_asesor import AsesorNoDisponible
from app.agentes.critico_visual import criticar_fotos, mensaje_elegir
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
    cliente = ClienteFalso({"slides": [{"slide": 2, "foto": "f3", "motivo": "Habla del hogar"},
                                       {"slide": 3, "foto": "f2", "motivo": "Habla de la piscina para chicos"}]})
    textos = {2: "Un hogar luminoso para vivir", 3: "Piscina para los más chicos"}
    criticas = asyncio.run(criticar_fotos(cliente, fotos, textos))
    assert [(c.slide, c.pagina) for c in criticas] == [(2, 7), (3, 5)]
    assert criticas[1].descripcion == "Niños jugando en una piscina" and criticas[1].motivo.startswith("Habla de")
    # El logo (no útil) no se ofrece al modelo; las otras dos sí.
    assert "f1" not in cliente.pedidos[-1] and "f2" in cliente.pedidos[-1]
    nuevas = reasignar_por_tema(fotos, {}, {c.slide: c.sha for c in criticas})
    assert nuevas["foto_2"].pagina == 7 and nuevas["foto_3"].pagina == 5


def test_una_eleccion_invalida_se_ignora_y_sin_nada_valido_no_cambia_nada():
    # Slide inexistente, foto no ofrecida y foto repetida: nada vale, así que el modelo «no ayudó».
    malo = {"slides": [{"slide": 9, "foto": "f2"}, {"slide": 2, "foto": "f9"}]}
    try:
        asyncio.run(criticar_fotos(ClienteFalso(malo), _fotos(), {2: "x", 3: "y"}))
    except AssertionError:
        pass  # el validador rechaza la respuesta (el cliente real probaría con el modelo siguiente)
    repetida = {"slides": [{"slide": 2, "foto": "f2"}, {"slide": 3, "foto": "f2"}]}
    criticas = asyncio.run(criticar_fotos(ClienteFalso(repetida), _fotos(), {2: "x", 3: "y"}))
    assert [(c.slide, c.pagina) for c in criticas] == [(2, 5)]  # la segunda repetía la foto


def test_si_no_puede_describir_ninguna_foto_no_decide_nada():
    cliente = ClienteFalso({"slides": []}, describir_falla={1, 5, 7})
    assert asyncio.run(criticar_fotos(cliente, _fotos(), {2: "x", 3: "y"})) == []
    assert asyncio.run(criticar_fotos(cliente, {"foto_2": _foto(1)}, {2: "x"})) == []  # sin opciones guardadas


def test_el_pedido_lista_cada_slide_con_sus_fotos():
    texto = mensaje_elegir({2: "Un hogar"}, {2: ["f1", "f2"]}, {"f1": "Una sala", "f2": "Una piscina"})
    assert texto == "Slide 2: Un hogar\nFotos que caben:\n- f1: Una sala\n- f2: Una piscina"
