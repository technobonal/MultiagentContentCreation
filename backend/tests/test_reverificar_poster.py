"""UF2 · «Arreglar» en un póster: la persona completa o cambia un dato y el código lo compara con la fuente."""

import asyncio

import pytest

from app.agentes.cliente_llm import RespuestaLLM  # noqa: F401  (carga el módulo antes que los agentes)
from app.fuentes.cargador_fuente import FuenteCargada, fragmentar
from app.resolution import cargar_fichas, resolver
from app.runs.aprobacion import DecisionInvalida
from app.runs.orquestador_real import Agentes, ejecutar_run_real
from app.runs.registro import Ejecucion
from app.runs.reverificacion import validar_reverificacion
from app.runs.reverificar_poster import COMPLETADO, reverificador_poster
from app.runs.semaforo import informe
from app.runs.sello import calcular_sello, verificaciones_vigentes
from tests.test_director_poster import TEXTO, ClienteFalso, _respuesta
from tests.test_orquestador_poster import ENTRADA

FUENTE = FuenteCargada("guia.md", TEXTO, "a" * 64, len(TEXTO), fragmentar(TEXTO))


def _corregir(respuesta: str, *pedidos: dict[str, str]):
    """Genera el póster, pide la decisión y aplica cada pedido. Todo evento pasa por el validador del contrato."""
    resolucion, motivos = resolver(ENTRADA, cargar_fichas())
    assert motivos == []

    async def principal():
        ejecucion = Ejecucion("run_poster2", ENTRADA, resolucion, "real")
        await ejecutar_run_real(ejecucion, FUENTE, ClienteFalso([respuesta]), {}, Agentes(), esperar_aprobacion=False)
        ejecucion.eventos.pop()  # sin `run_finalizada`: como si siguiera esperando la decisión
        corregir = reverificador_poster(ejecucion, FUENTE)
        for cambios in pedidos:
            await corregir(validar_reverificacion(
                {"slide": 1, "modo": "edicion", "ediciones": [{"slide": 1, "campo": c, "texto": t} for c, t in cambios.items()]},
                ejecucion.eventos, resolucion.ficha))
        return ejecucion.eventos

    return asyncio.run(principal())


def _sello(eventos):
    return tuple(calcular_sello(verificaciones_vigentes(eventos)).values())


def test_completar_la_fecha_que_falta_pone_el_poster_en_verde_sin_contarla_como_verificada():
    antes = _corregir(_respuesta(cuando=None))
    assert informe(antes)["visto_bueno"] is False
    eventos = _corregir(_respuesta(cuando=None), {"cuando": "Viernes 20 de marzo, 9:00"})
    editada = next(e for e in eventos if e["tipo"] == "editada")
    assert editada["payload"]["texto_antes"] == ""
    assert informe(eventos)["visto_bueno"] is True
    cierre = next(e for e in eventos if e["tipo"] == "hallazgo_corregido")
    assert cierre["payload"]["reevaluacion"] == COMPLETADO
    assert _sello(eventos) == (1, 1)  # solo el lugar, que sí está en la fuente


def test_el_dato_que_completo_la_persona_cuenta_si_esta_en_la_fuente():
    eventos = _corregir(_respuesta(cuando=None), {"cuando": "jueves 12 de marzo a las 18:00"})
    assert informe(eventos)["visto_bueno"] is True and _sello(eventos) == (2, 2)


def test_cambiar_una_fecha_mala_por_la_del_documento_la_arregla_y_otra_inventada_no():
    mala = _respuesta(cuando=("Viernes 13 de marzo, 19:00", "el jueves 12 de marzo a las 18:00"))
    bien = _corregir(mala, {"cuando": "Jueves 12 de marzo, 18:00"})
    assert informe(bien)["visto_bueno"] is True and _sello(bien) == (2, 2)
    sigue = _corregir(mala, {"cuando": "Sábado 14 de marzo, 20:00"})
    assert informe(sigue)["visto_bueno"] is False
    # Dos intentos sobre el mismo póster: el segundo lo arregla.
    assert informe(_corregir(mala, {"cuando": "Sábado 14 de marzo"}, {"cuando": "Jueves 12 de marzo, 18:00"}))["visto_bueno"] is True


def test_editar_otro_campo_no_tapa_un_dato_que_seguia_sin_verificar():
    sin_cita = _respuesta(cuando=("Jueves 12 de marzo", "una cita que nadie escribió nunca"))
    eventos = _corregir(sin_cita, {"titulo": "Tu equipo, más ágil"})
    assert informe(eventos)["visto_bueno"] is True  # el código la encuentra: «jueves 12 de marzo» está en la fuente
    inventada = _respuesta(cuando=("Martes 3 de abril", "una cita que nadie escribió nunca"))
    assert informe(_corregir(inventada, {"titulo": "Tu equipo, más ágil"}))["visto_bueno"] is False


def test_una_cifra_inventada_en_un_texto_libre_se_arregla_quitandola_y_una_nueva_se_marca():
    con_cifra = _respuesta(quien=("Con Ana Pérez y 300 personas", None))
    bien = _corregir(con_cifra, {"quien": "Con Ana Pérez"})
    assert informe(bien)["visto_bueno"] is True and _sello(bien) == (2, 2)
    assert informe(_corregir(_respuesta(), {"titulo": "Ya somos 900"}))["visto_bueno"] is False


def test_el_agente_no_corrige_posters_y_lo_dice():
    resolucion, _ = resolver(ENTRADA, cargar_fichas())
    with pytest.raises(DecisionInvalida) as e:
        validar_reverificacion({"slide": 1, "modo": "agente"}, [], resolucion.ficha)
    assert "lo corriges tú" in e.value.motivos[0]
