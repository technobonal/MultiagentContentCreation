/**
 * Pestaña «Calidad» (plan M3): métricas de calidad de los runs: respaldo de la fuente, dónde se equivoca cada
 * agente, qué se repite y por qué se descartan las citas. Todo sale de las métricas guardadas, por código.
 *
 * Los filtros se aplican al cambiar (sin botón «Buscar»). Al recargar, el tablero anterior queda atenuado en su
 * lugar (sin saltos ni parpadeo); solo la primera carga muestra «Cargando…».
 */
import { imprimir } from "../lib/imprimir.ts";
import { useEffect, useRef, useState } from "react";
import { pedirAprendizaje } from "./api.ts";
import type { Aprendizaje, Filtros, Resultado } from "./api.ts";
import { CitasPorCausa } from "./CitasPorCausa.tsx";
import { DetalleErrores } from "./DetalleErrores.tsx";
import { ErroresRepetidos } from "./ErroresRepetidos.tsx";
import type { Seleccion } from "./graficos.ts";
import { ErroresPorAgente } from "./ErroresPorAgente.tsx";
import { FiltrosAprendizaje } from "./FiltrosAprendizaje.tsx";
import { NumerosClave } from "./NumerosClave.tsx";
import { LeyendaGrupos } from "./EtiquetaGrupo.tsx";
import { LeccionesAgentes } from "./LeccionesAgentes.tsx";
import { TendenciaErrores } from "./TendenciaErrores.tsx";
import { TokensPorCarrusel } from "./TokensPorCarrusel.tsx";

interface Props {
  personal?: boolean; // SD1d: con cuentas, las métricas son solo de quien entró («Tus métricas»)
  alCrear?: () => void; // el estado vacío invita al primer carrusel (lleva al Lienzo)
}

export function PanelAprendizaje({ personal = false, alCrear }: Props) {
  const [filtros, setFiltros] = useState<Filtros>({});
  const [resultado, setResultado] = useState<Resultado | null>(null); // null = pidiendo
  const [ultimo, setUltimo] = useState<Aprendizaje | null>(null); // última respuesta buena (se muestra al recargar)
  const [intento, setIntento] = useState(0); // «Reintentar» lo incrementa para volver a pedir
  const [seleccion, setSeleccion] = useState<Seleccion | null>(null); // qué errores mira «Detalle de errores»
  const detalle = useRef<HTMLElement>(null);

  // Elegir un error repetido lleva al detalle ya filtrado (y el foco va ahí, para teclado y lector de pantalla).
  function verDetalle(sel: Seleccion) {
    setSeleccion(sel);
    requestAnimationFrame(() => {
      detalle.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      detalle.current?.focus({ preventScroll: true });
    });
  }

  useEffect(() => {
    let vigente = true; // si los filtros cambian antes de que llegue la respuesta, esta se descarta
    setResultado(null);
    void pedirAprendizaje(filtros).then((r) => {
      if (!vigente) return;
      setResultado(r);
      if (r.ok) setUltimo(r.datos);
    });
    return () => {
      vigente = false;
    };
  }, [filtros, intento]);

  const cargando = resultado === null;
  const datos = resultado?.ok ? resultado.datos : cargando ? ultimo : null;
  const hayFiltros = Object.values(filtros).some(Boolean);
  // Sin ningún run (y sin filtros puestos) no hay nada que filtrar, leer ni imprimir: solo la invitación.
  const vacio = !hayFiltros && ultimo?.resumen.runs === 0;

  return (
    <section className="aprendizaje" aria-labelledby="titulo-aprendizaje">
      <header className="aprendizaje-cabecera">
        {/* Arriba a la derecha, como «Imprimir reporte» en el run: mismo lugar, cada uno imprime su pantalla. */}
        {!vacio && (
          <button
            type="button"
            className="boton boton--secundaria boton--chico boton-imprimir"
            disabled={!datos}
            onClick={() => imprimir("calidad")}
          >
            🖨 Imprimir métricas
          </button>
        )}
        <h2 id="titulo-aprendizaje">
          {personal ? "Tus métricas" : "Métricas de calidad"}
        </h2>
        <p className="aprendizaje-bajada">
          {personal ? "De tus carruseles: d" : "D"}ónde se equivocó cada agente,
          qué se repite y cuánto de lo que dicen los carruseles está respaldado
          por la fuente. Todo sale de lo que pasó en los runs, calculado por
          código.
        </p>
        {!vacio && <LeyendaGrupos />}
      </header>

      {ultimo !== null && !vacio && (
        <FiltrosAprendizaje
          filtros={filtros}
          disponibles={ultimo.filtros.disponibles}
          onCambiar={setFiltros}
        />
      )}

      <div
        aria-live="polite"
        aria-busy={cargando}
        className={cargando && datos ? "tablero recargando" : "tablero"}
      >
        {cargando && datos === null && (
          <p className="aprendizaje-estado">Cargando métricas…</p>
        )}

        {resultado !== null && !resultado.ok && (
          <div className="aprendizaje-estado aprendizaje-error" role="alert">
            <p>No se pudieron cargar las métricas: {resultado.error}</p>
            <button
              type="button"
              className="boton boton--secundaria"
              onClick={() => setIntento((n) => n + 1)}
            >
              Reintentar
            </button>
          </div>
        )}

        {datos && datos.resumen.runs === 0 && (
          <div className="aprendizaje-estado">
            {hayFiltros ? (
              <>
                <p>Ningún run coincide con estos filtros.</p>
                <button
                  type="button"
                  className="boton boton--secundaria"
                  onClick={() => setFiltros({})}
                >
                  Limpiar filtros
                </button>
              </>
            ) : (
              <div className="aprendizaje-vacio">
                <span className="aprendizaje-vacio-icono" aria-hidden="true">
                  ✦
                </span>
                <h3>
                  {personal
                    ? "Tu tablero arranca con tu primer carrusel"
                    : "Todavía no hay runs guardados"}
                </h3>
                <p>
                  Cada carrusel que termine (aprobado, rechazado o sin decisión)
                  suma aquí qué tan respaldado está por la fuente y dónde se
                  equivocó cada agente.
                </p>
                {alCrear && (
                  <button
                    type="button"
                    className="boton boton--principal"
                    onClick={alCrear}
                  >
                    Crear mi primer carrusel
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {datos && datos.resumen.runs > 0 && (
          <>
            <NumerosClave resumen={datos.resumen} tendencia={datos.tendencia} />
            <div className="bento">
              <div className="bento-ancho">
                <TendenciaErrores tendencia={datos.tendencia} />
              </div>
              <ErroresPorAgente filas={datos.por_agente} />
              <CitasPorCausa resumen={datos.resumen} />
              <div className="bento-ancho">
                <TokensPorCarrusel tendencia={datos.tendencia} />
              </div>
              <div className="bento-ancho">
                <ErroresRepetidos
                  repetidos={datos.repetidos}
                  onElegir={verDetalle}
                />
              </div>
              <div className="bento-ancho">
                <LeccionesAgentes
                  lecciones={datos.lecciones}
                  onCambio={() => setIntento((n) => n + 1)}
                />
              </div>
              <div className="bento-ancho">
                <DetalleErrores
                  ref={detalle}
                  hallazgos={datos.hallazgos}
                  seleccion={seleccion}
                  onQuitar={() => setSeleccion(null)}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </section>
  );
}
