"""Adaptadores entre el ciclo de corrección y los agentes reales (tanda 8B).

`ejecutar_ciclo` pide dos funciones: `revisar(estado, alcance)` y `corregir(responsable, slide,
hallazgos, estado)`. Aquí se construyen con los agentes de verdad:

  - `RevisorCarrusel`: revisor de código (todo, es barato y determinista) + revisor de fidelidad
    (LLM, solo los slides en `alcance`). Las funciones del revisor se inyectan para no depender de
    dónde vivan (`revisar_codigo`, `revisar_fidelidad`, `con_ids`).
  - `CorrectorCarrusel`: según el `responsable` del hallazgo. Hoy solo corrige `redactor` (reescribe
    el slide con las correcciones del revisor). `director_arte` es determinista (el mismo texto y kit
    dan los mismos eventos) y `estratega` implica reasignar fragmentos de todo el carrusel: ambos
    devuelven el MISMO estado (objeto idéntico) para que el ciclo pueda detectar que no hubo cambio.

El estado es inmutable: cada corrección devuelve un `EstadoCarrusel` nuevo.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from typing import Any

from app.agentes.ciclo_correccion import HallazgoAbierto, Revision
from app.agentes.comun import AgenteError, pedir_json
from app.agentes.estratega import Brief
from app.agentes.cliente_llm import LLMError
from app.agentes.red_seguridad import arreglar_slide
from app.agentes.revisor_codigo import comprobar_sin_traducir, crear_hallazgo, detectar_idioma, texto_roto
from app.agentes.redactor import PedidoLote, TextoSlide, bloque_cierre, campos_del_redactor, redactar_lote, redactar_slide
from app.agentes.revisor_fidelidad import Afirmacion, aviso_idioma

log = logging.getLogger(__name__)

# Red de seguridad: traducción de UNA oración de la fuente (sin agregar nada; la verifica el revisor como siempre).
TRADUCIR_ORACION = (
    "Traducí la oración al idioma indicado, fiel y natural, sin agregar ni quitar información. Si está toda en "
    "mayúsculas, escribila en minúsculas normales. Respondé solo JSON: {\"texto\": \"...\"}"
)

# Escalón 2 de la escalera: va primero entre las correcciones (parte variable del mensaje: no rompe el caché).
CORRECCION_ESTRICTA = (
    "[MODO ESTRICTO] La corrección anterior no alcanzó. Reescribí la frase marcada diciendo SOLO lo que dicen los "
    "fragmentos, como traducción literal si la fuente está en otro idioma: sin cifras, promesas, adjetivos ni "
    "beneficios que no estén escritos ahí. Si los fragmentos no respaldan esa idea, sacá la frase y usá otra que sí "
    "esté en ellos."
)

# El mismo escalón cuando el texto es fiel y solo se repite: el modo estricto devolvía la misma frase (run_6b3f2657).
CORRECCION_REPETIDA = (
    "[SEGUNDO INTENTO] La versión anterior volvió a repetirse. Cambiá SOLO el campo señalado y dejá los demás como están. "
    "Escribí una frase completa con OTRO dato concreto de los fragmentos (un lugar, un servicio, un nombre), sin usar las "
    "palabras que se repiten."
)

# Límites de las correcciones que se le pasan al redactor (para no inflar el prompt).
MAX_CORRECCIONES = 5
# Memoria de frases rechazadas por slide (pendiente chico, 2026-12-24): cuántas se recuerdan y su largo en el aviso.
RECHAZADAS_MAX = 4
RECHAZADA_MAX_CHARS = 160
CORRECCION_MAX_CHARS = 400
EVIDENCIA_MAX_CHARS = 200


@dataclass(frozen=True, eq=False)
class EstadoCarrusel:
    """Lo que el ciclo corrige: el brief y los textos por slide.

    `eq=False` a propósito: la identidad del objeto indica si una corrección cambió algo.
    """

    textos: dict[int, TextoSlide]  # número de slide -> redacción vigente
    brief: Brief


def texto_de_correccion(hallazgo: HallazgoAbierto) -> str:
    """Convierte un hallazgo en la instrucción de corrección que lee el redactor."""
    p = hallazgo.payload
    evidencia = str(p.get("evidencia", ""))[:EVIDENCIA_MAX_CHARS]
    texto = f"[{p.get('gravedad')}] {p.get('explicacion')} Acción: {p.get('accion')} (evidencia: {evidencia})"
    return texto[:CORRECCION_MAX_CHARS]


def _aviso_idioma(entrada: Any, fuente: Any) -> str:
    """Aviso de idiomas para el revisor; vacío si faltan datos (las pruebas usan entradas y fuentes mínimas)."""
    idioma = (entrada.get("fuente") or {}).get("idioma_salida") if isinstance(entrada, dict) else None
    texto = getattr(fuente, "texto", None)
    return aviso_idioma(idioma, texto) if isinstance(texto, str) else ""


class RevisorCarrusel:
    """Función `revisar` del ciclo: junta hallazgos de código y de fidelidad en una `Revision`."""

    def __init__(
        self,
        cliente: Any,
        resolucion: Any,
        kit: dict,
        entrada: dict,
        fuente: Any,
        *,
        revisar_codigo: Callable[..., list],
        revisar_fidelidad: Callable[..., Any],
        con_ids: Callable[..., list[dict]],
        pedir: Callable[..., Any] | None = None,
        lecciones: str = "",
    ):
        self.cliente = cliente
        self.resolucion = resolucion
        self.kit = kit
        self.entrada = entrada
        self.fuente = fuente
        self._revisar_codigo = revisar_codigo
        self._revisar_fidelidad = revisar_fidelidad
        self._con_ids = con_ids
        self.pedir = pedir  # función de pedido al LLM (las pruebas la simulan)
        # Al final del mensaje: aviso de idiomas si el carrusel traduce la fuente (A3c-1) y lecciones aprobadas (A6).
        self._lecciones = _aviso_idioma(entrada, fuente) + lecciones
        # Últimas verificaciones por slide: el orquestador las usa para el sello final.
        self.verificaciones: dict[int, list[dict]] = {}
        # «Que lo corrija el agente» (2026-12-22, run_0c1ace14): una frase «no_verificada» (cita no literal) pone el
        # slide en rojo pero no abre hallazgo, así que el agente no tenía nada que corregir. Encendido, cada una se
        # vuelve un hallazgo del redactor y la escalera la arregla. Apagado durante el run (la invariante de siempre).
        self.exigir_verificadas = False
        # CR4-1: último veredicto de cada frase, por slide y texto. Una frase que no cambió no se vuelve a pagar.
        self._juzgadas: dict[int, dict[str, Afirmacion]] = {}

    def recordar(self, eventos: Iterable[Mapping[str, Any]]) -> None:
        """Guarda los veredictos de eventos `verificacion_fidelidad` (también los de un run reanudado, en orden)."""
        for e in eventos:
            if e.get("tipo", "verificacion_fidelidad") != "verificacion_fidelidad":
                continue
            afirmacion = Afirmacion(slide=e["slide"], **e["payload"])
            self._juzgadas.setdefault(e["slide"], {})[afirmacion.afirmacion] = afirmacion

    def todas_las_verificaciones(self) -> list[dict]:
        """Verificaciones vigentes de todos los slides, ordenadas por número de slide."""
        salida: list[dict] = []
        for numero in sorted(self.verificaciones):  # un bloque por slide, en orden
            salida.extend(self.verificaciones[numero])
        return salida

    async def __call__(self, estado: EstadoCarrusel, alcance: set[int] | None) -> Revision:
        """Revisa el carrusel; con `alcance` la fidelidad solo mira esos slides."""
        # Los revisores reciben listas de TextoSlide ordenadas por número de slide (no diccionarios).
        todos = [estado.textos[n] for n in sorted(estado.textos)]
        # El código es determinista y barato: se revisa siempre todo el carrusel.
        hallazgos = self._con_ids(self._revisar_codigo(self.resolucion, self.kit, todos, self.entrada))
        # Copias de la fuente sin traducir: necesitan la fuente, que `revisar_codigo` no recibe (es por código igual).
        texto_fuente = getattr(self.fuente, "texto", None)
        hallazgos = hallazgos + self._con_ids(
            comprobar_sin_traducir(todos, self.entrada, texto_fuente if isinstance(texto_fuente, str) else None)
        )

        # La fidelidad cuesta LLM: solo los slides del alcance (o todos si no hay alcance).
        subconjunto = [t for t in todos if alcance is None or t.numero in alcance]
        eventos: list[dict] = []
        # Sin slides que revisar no se gasta ninguna llamada.
        if subconjunto:
            resultado = await self._revisar_fidelidad(
                self.cliente, estado.brief, self.fuente, subconjunto, pedir=self.pedir, lecciones=self._lecciones,
                previas=self._juzgadas,
            )
            hallazgos = hallazgos + self._con_ids(resultado.hallazgos)
            eventos = [a.a_evento() for a in resultado.afirmaciones]
            for a in resultado.afirmaciones:
                self._juzgadas.setdefault(a.slide, {})[a.afirmacion] = a
            if self.exigir_verificadas:
                hallazgos = hallazgos + self._con_ids([
                    crear_hallazgo(
                        "fidelidad", "mayor", a.slide, f"Sin cita literal: {a.afirmacion}",
                        "El revisor no encontró en la fuente una cita literal que respalde esta frase.",
                        "Reescribe la frase con algo que esté en los fragmentos, o quítala.", "redactor")
                    for a in resultado.afirmaciones if a.veredicto == "no_verificada"
                ])

        # Se reemplazan las verificaciones de los slides revisados; las de los demás se conservan.
        for texto in subconjunto:  # cada slide revisado parte de cero
            self.verificaciones[texto.numero] = []
        for evento in eventos:  # cada afirmación va al bloque de su slide
            self.verificaciones.setdefault(evento["slide"], []).append(evento)
        return Revision(hallazgos=hallazgos, verificaciones=eventos)


class CorrectorCarrusel:
    """Función `corregir` del ciclo: despacha cada grupo de hallazgos al agente responsable."""

    def __init__(
        self,
        cliente: Any,
        entrada: dict,
        resolucion: Any,
        fuente: Any,
        *,
        redactar: Callable[..., Any] = redactar_slide,
        lecciones: str = "",
        redactar_en_lote: Callable[..., Any] = redactar_lote,
        lote_max: int = 1,
    ):
        self.cliente = cliente
        self.entrada = entrada
        self.resolucion = resolucion
        self.fuente = fuente
        self._redactar = redactar  # se inyecta para probar sin LLM
        self._lecciones = lecciones  # bloque de lecciones aprobadas para el redactor (plan A6)
        self._redactar_lote = redactar_en_lote  # CR1: se inyecta para probar sin LLM
        self._lote_max = max(1, lote_max)  # 1 = sin lote (una llamada por slide, como antes)
        # CR1: reescrituras ya hechas en lote, por (slide, correcciones); `corregir` las toma sin otra llamada.
        self._anticipados: dict[tuple[int, tuple[str, ...]], TextoSlide] = {}
        # Escalera: último escalón usado por slide. Va por slide y no por hallazgo porque cada reescritura cambia la
        # frase, y el revisor la marca como un hallazgo NUEVO (otra evidencia) con sus intentos en cero.
        self._escalones: dict[int, int] = {}
        # Oraciones de la fuente que la red ya puso en cada slide (en su idioma original): si el revisor vuelve a
        # marcar el slide, la red pone OTRA (pedido de Frank: «que pueda colocar otra si esa no queda bien»).
        self._probadas: dict[int, set[str]] = {}
        # Frases que el revisor ya marcó en cada slide, en rondas anteriores: el redactor no debe volver a ellas.
        self._rechazadas: dict[int, list[str]] = {}

    def _escalon(self, slide: int, hallazgos: list[HallazgoAbierto]) -> int:
        """Escalón que toca: uno más que el último usado en el slide o que los intentos de sus hallazgos."""
        return 1 + max(self._escalones.get(slide, 0), *(h.intentos for h in hallazgos))

    def reiniciar_escalera(self) -> None:
        """Cada «Que lo corrija el agente» arranca la escalera desde el escalón que digan sus hallazgos."""
        self._escalones.clear()

    async def anticipar(self, grupos: list[tuple[str | None, int | None, list[HallazgoAbierto]]], estado: EstadoCarrusel) -> None:
        """CR1: pide en lote las reescrituras del redactor de la ronda. Si el lote falla, no pasa nada: cada slide
        se corrige después por el camino individual (`__call__`)."""
        self._anticipados.clear()
        pedidos = []
        for responsable, slide, lista in grupos:
            if responsable != "redactor" or slide is None or (escalon := self._escalon(slide, lista)) >= 3:
                continue  # desde el escalón 3 arregla el código: no hay nada que pedir
            pedidos.append(PedidoLote(slide, self._pedido_escalon(escalon, slide, lista)))
        if self._lote_max < 2 or len(pedidos) < 2:
            return
        for i in range(0, len(pedidos), self._lote_max):
            tanda = pedidos[i : i + self._lote_max]
            if len(tanda) < 2:  # un slide suelto va por el camino individual, que tiene su propio reintento
                continue
            try:
                hechos = await self._redactar_lote(
                    self.cliente, self.entrada, self.resolucion, self.fuente, estado.brief, tanda,
                    lecciones=self._guia(estado, {p.numero for p in tanda}),
                )
            except (AgenteError, LLMError) as exc:
                log.warning("Corrección en lote de los slides %s falló; se corrigen de a uno: %s", [p.numero for p in tanda], exc)
                continue
            for p in tanda:
                if p.numero in hechos:
                    self._anticipados[(p.numero, p.correcciones)] = hechos[p.numero]

    def _guia(self, estado: EstadoCarrusel, slides: set[int]) -> str:
        """Las lecciones y, si se reescribe el cierre, lo que ya contó el carrusel (con los textos de ahora)."""
        return self._lecciones + bloque_cierre(self.resolucion.ficha, {n: t.campos for n, t in estado.textos.items()}, slides)

    def _correcciones_slide(self, slide: int, hallazgos: list[HallazgoAbierto]) -> tuple[str, ...]:
        """Correcciones del revisor más, si las hay, las frases ya rechazadas en rondas anteriores del slide."""
        base = self._correcciones(hallazgos)
        previas = self._rechazadas.get(slide)
        if not previas:
            return base
        lista = "; ".join(f"«{t}»" for t in previas)
        return (*base, f"Estas versiones ya se rechazaron en este slide: no las repitas ni las reformules con las mismas "
                       f"ideas: {lista}.")

    def _pedido_escalon(self, escalon: int, slide: int, hallazgos: list[HallazgoAbierto]) -> tuple[str, ...]:
        """Correcciones que recibe el redactor en este escalón; igual en lote que de a uno (son la clave del lote)."""
        correcciones = self._correcciones_slide(slide, hallazgos)
        if escalon != 2:
            return correcciones
        solo_repite = all(h.payload.get("dimension") == "variedad" for h in hallazgos)
        return (CORRECCION_REPETIDA if solo_repite else CORRECCION_ESTRICTA, *correcciones)

    def _recordar_rechazadas(self, slide: int, hallazgos: list[HallazgoAbierto]) -> None:
        """Guarda la frase marcada de cada hallazgo (su evidencia), sin repetir y solo las últimas."""
        lista = self._rechazadas.setdefault(slide, [])
        for h in hallazgos:
            if h.payload.get("dimension") != "fidelidad":  # largo, contraste…: la evidencia no es una frase a evitar
                continue
            texto = str(h.payload.get("evidencia") or "").strip()[:RECHAZADA_MAX_CHARS]
            if texto and texto not in lista:
                lista.append(texto)
        del lista[:-RECHAZADAS_MAX]

    @staticmethod
    def _correcciones(hallazgos: list[HallazgoAbierto]) -> tuple[str, ...]:
        return tuple(texto_de_correccion(h) for h in hallazgos[:MAX_CORRECCIONES])

    async def __call__(
        self, responsable: str | None, slide: int | None, hallazgos: list[HallazgoAbierto], estado: EstadoCarrusel
    ) -> EstadoCarrusel:
        """Corrige lo que se pueda y devuelve el estado nuevo (o el mismo objeto si no hubo cambio)."""
        # Solo el redactor corrige hoy, y solo si el hallazgo apunta a un slide concreto.
        if responsable == "redactor" and slide is not None:
            return await self._corregir_redactor(slide, hallazgos, estado)
        log.info("Sin corrección automática para responsable=%s slide=%s", responsable, slide)
        return estado

    async def _corregir_redactor(
        self, slide: int, hallazgos: list[HallazgoAbierto], estado: EstadoCarrusel
    ) -> EstadoCarrusel:
        """Escalera de corrección (2026-12-22): el escalón sale de cuántas veces ya se intentó cada hallazgo.

        1. Reescritura normal con las correcciones del revisor.
        2. Reescritura estricta: decir solo lo que dicen los fragmentos (traducción literal) o quitar la frase.
        3. Red de seguridad por código (`red_seguridad`): quita las frases marcadas. También entra si el redactor
           falla en los escalones 1 o 2: un slide marcado nunca vuelve sin cambios a la persona.
        """
        escalon = self._escalon(slide, hallazgos)
        self._escalones[slide] = escalon
        correcciones = self._pedido_escalon(escalon, slide, hallazgos)
        self._recordar_rechazadas(slide, hallazgos)  # cuentan desde la próxima ronda (hoy ya van en las correcciones)
        if escalon >= 3:
            return await self._red_de_seguridad(slide, hallazgos, estado)
        # CR1: si ya salió en el lote de esta ronda, no se gasta otra llamada.
        anticipado = self._anticipados.pop((slide, correcciones), None)
        arreglo = "agente_estricto" if escalon == 2 else "agente"
        if anticipado is not None:
            return replace(estado, textos={**estado.textos, slide: replace(anticipado, arreglo=arreglo)})
        try:
            nuevo = await self._redactar(
                self.cliente, self.entrada, self.resolucion, self.fuente, estado.brief, slide,
                correcciones=correcciones, lecciones=self._guia(estado, {slide}),
            )
        except (AgenteError, LLMError) as exc:  # salida inválida, truncada o sin cupo: salta a la red
            log.warning("El redactor no pudo reescribir el slide %s (%s): entra la red de seguridad", slide, exc)
            return await self._red_de_seguridad(slide, hallazgos, estado)
        # Estado nuevo con una copia del diccionario: el anterior no se toca.
        return replace(estado, textos={**estado.textos, slide: replace(nuevo, arreglo=arreglo)})

    async def _red_de_seguridad(self, slide: int, hallazgos: list[HallazgoAbierto], estado: EstadoCarrusel) -> EstadoCarrusel:
        """Escalón 3: arregla el slide por código. Si no reconoce ninguna frase marcada, deja el estado igual. Una
        oración de la fuente en otro idioma se traduce con un pedido mínimo; si eso falla, el campo queda como estaba
        antes de la red (nunca en otro idioma)."""
        slides = (getattr(self.resolucion, "ficha", None) or {}).get("slides", ())
        ficha = next((s for s in slides if s["numero"] == slide), None)
        actual = estado.textos.get(slide)
        if ficha is None or actual is None:
            return estado
        campos = campos_del_redactor(ficha)
        obligatorios = {c["nombre"].strip("{}") for c in ficha["campos"] if c.get("obligatorio")}
        indices = getattr(estado.brief, "fragmentos_por_slide", {}).get(slide, ())
        fragmentos = [self.fuente.fragmentos[i] for i in indices]
        arreglo = arreglar_slide(
            actual, campos, obligatorios, [h.payload for h in hallazgos], fragmentos,
            mismo_idioma=self._mismo_idioma(), probadas=self._probadas.get(slide, ()),
        )
        if arreglo is None:
            log.warning("Red de seguridad: el slide %s queda como estaba (sin frase reconocible o sin reemplazo que se entienda)", slide)
            return estado
        self._probadas.setdefault(slide, set()).update(
            arreglo.texto.campos[n] for n, a in arreglo.acciones.items() if a == "literal")
        self._probadas[slide].update(arreglo.a_traducir.values())
        campos_nuevos = dict(arreglo.texto.campos)
        maximos = dict(campos)
        for nombre, oracion in arreglo.a_traducir.items():
            traducida = await self._traducir(oracion, maximos.get(nombre, 120))
            if traducida and texto_roto(traducida):
                traducida = None
            campos_nuevos[nombre] = traducida if traducida else actual.campos.get(nombre, "")
            arreglo.acciones[nombre] = "traducida" if traducida else "sin_cambio"
        log.info("Red de seguridad: slide %s arreglado (%s)", slide, arreglo.acciones)
        acciones = set(arreglo.acciones.values())
        if acciones == {"sin_cambio"}:  # el mismo objeto: el ciclo ve que no hubo cambio y lo deja a la persona
            return estado
        como = "frase_traducida" if "traducida" in acciones else "frase_fuente" if "literal" in acciones else "quito_frase"
        return replace(estado, textos={**estado.textos, slide: replace(arreglo.texto, campos=campos_nuevos, arreglo=como)})

    def _mismo_idioma(self) -> bool:
        """True solo si la fuente está CONFIRMADA en el idioma del carrusel (texto entero; sin pistas, no se arriesga)."""
        texto = getattr(self.fuente, "texto", None)
        salida = str(((self.entrada or {}).get("fuente") or {}).get("idioma_salida") or "").split("-")[0].casefold()
        return isinstance(texto, str) and bool(salida) and detectar_idioma(texto) == salida

    async def _traducir(self, oracion: str, maximo: int) -> str | None:
        """Traduce UNA oración de la fuente al idioma del carrusel (pedido mínimo, fiel por construcción)."""
        idioma = ((self.entrada or {}).get("fuente") or {}).get("idioma_salida") or "es"
        mensajes = [
            {"role": "system", "content": TRADUCIR_ORACION},
            {"role": "user", "content": f"Idioma de destino: {idioma}. Máximo {maximo} caracteres.\nOración: {oracion}"},
        ]
        try:
            dato, _ = await pedir_json(
                self.cliente, "redactor", mensajes,
                lambda d: [] if isinstance(d, dict) and isinstance(d.get("texto"), str) and 0 < len(d["texto"].strip()) <= maximo
                else [f"«texto» debe tener entre 1 y {maximo} caracteres"],
                max_tokens=300,
            )
        except (AgenteError, LLMError) as exc:
            log.warning("Red de seguridad: no se pudo traducir «%s»: %s", oracion[:60], exc)
            return None
        return dato["texto"].strip()