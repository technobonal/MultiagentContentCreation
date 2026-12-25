"""CR4-2: «Corregir todos los rojos» reescribe en lote (también en modo estricto) y el tope alcanza a la red."""

import asyncio
from types import SimpleNamespace

from app import config
from app.agentes.adaptadores_ciclo import CORRECCION_ESTRICTA, CorrectorCarrusel, EstadoCarrusel
from app.agentes.ciclo_correccion import Revision, ejecutar_ciclo
from app.agentes.redactor import TextoSlide
from app.runs.orquestador_real import Agentes, _reverificador
from app.runs.reverificacion import Reverificacion
from tests.test_correccion_lote import BRIEF, ENTRADA, FUENTE, RESOLUCION
from tests.test_escalera_correccion import _corrector, _estado, _hallazgo


def _abrir(n, seq):
    """Evento de un hallazgo que quedó abierto en el run: al reconstruirlo ya cuenta un intento (escalón 2)."""
    return {"tipo": "hallazgo_abierto", "slide": n, "seq": seq, "payload": {**_hallazgo().payload, "hallazgo_id": f"h{seq}"}}


def _reverificar(pedido, revisar):
    """Corre un pedido con redactores falsos; devuelve (lotes, individuales, textos vigentes)."""
    lotes, individuales = [], []

    async def lote(cliente, entrada, resolucion, fuente, brief, pedidos, lecciones=""):
        lotes.append(pedidos)
        return {p.numero: TextoSlide(p.numero, {"titulo": f"Nuevo {p.numero}"}, (), "m", False) for p in pedidos}

    async def individual(*args, **kw):
        individuales.append(args[5])
        return TextoSlide(args[5], {"titulo": "De a uno"}, (), "m", False)

    corrector = CorrectorCarrusel(None, ENTRADA, RESOLUCION, FUENTE, redactar=individual, redactar_en_lote=lote, lote_max=3)
    eventos = [_abrir(2, 1), _abrir(3, 2)]

    async def emitir(**e):
        eventos.append({**e, "seq": len(eventos) + 1})
        return eventos[-1]

    textos = {n: TextoSlide(n, {"titulo": "Viejo"}, (), "m", False) for n in (2, 3)}
    reverificar = _reverificador(SimpleNamespace(eventos=eventos, emitir=emitir), BRIEF, textos, SimpleNamespace(),
                                 corrector, revisar, corrector, Agentes(), corrector.anticipar)
    asyncio.run(reverificar(pedido))
    return lotes, individuales, textos


async def _rechaza_lo_viejo(estado, alcance):
    return Revision(hallazgos=[{"slide": n, "payload": _hallazgo().payload} for n in sorted(alcance)
                               if estado.textos[n].campos["titulo"] == "Viejo"])


def test_corregir_todos_los_rojos_reescribe_los_slides_en_una_llamada():
    lotes, individuales, textos = _reverificar(Reverificacion(2, "agente", (), (2, 3)), _rechaza_lo_viejo)
    assert len(lotes) == 1 and not individuales
    # Venían abiertos del run: entran en el escalón estricto, y el lote lleva esa instrucción.
    assert [(p.numero, p.correcciones[0]) for p in lotes[0]] == [(2, CORRECCION_ESTRICTA), (3, CORRECCION_ESTRICTA)]
    assert {n: (t.campos["titulo"], t.arreglo) for n, t in textos.items()} == {
        2: ("Nuevo 2", "agente_estricto"), 3: ("Nuevo 3", "agente_estricto")}


def test_en_modo_edicion_no_se_reescribe_nada():
    lotes, individuales, textos = _reverificar(Reverificacion(2, "edicion"), _rechaza_lo_viejo)
    assert not lotes and not individuales and textos[2].campos == {"titulo": "Viejo"}


def test_el_tope_alcanza_para_llegar_a_la_red_de_seguridad_con_un_hallazgo_nuevo():
    async def redactar(*args, **kw):
        return _estado().textos[1]  # el redactor insiste con la misma frase

    async def revisar(estado, alcance):
        mala = "Garantiza" in estado.textos[1].campos["cuerpo"]
        return Revision(hallazgos=[{"slide": 1, "payload": _hallazgo().payload}] if mala else [])

    seq = iter(range(1, 99))

    async def emitir(**e):
        return {**e, "seq": next(seq)}

    async def correr(tope):
        return await ejecutar_ciclo(_estado(), revisar=revisar, corregir=_corrector(redactar), emitir=emitir, max_rondas=tope)

    final = asyncio.run(correr(config.REVERIF_RONDAS_AGENTE))
    assert final.estado_final == "aprobado" and final.estado.textos[1].arreglo == "quito_frase"
    assert asyncio.run(correr(config.REVERIF_RONDAS_AGENTE - 1)).estado_final == "requiere_humano"  # ni una menos
