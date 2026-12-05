/**
 * Pestaña «Calidad» (plan M3): métricas de calidad de los runs: respaldo de la fuente, dónde se equivoca cada
 * agente, qué se repite y por qué se descartan las citas. Todo sale de las métricas guardadas, por código.
 *
 * Los filtros se aplican al cambiar (sin botón «Buscar»). Al recargar, el tablero anterior queda atenuado en su
 * lugar (sin saltos ni parpadeo); solo la primera carga muestra «Cargando…».
 */
import { useEffect, useState } from "react";
import { pedirAprendizaje } from "./api.ts";
import type { Aprendizaje, Filtros, Resultado } from "./api.ts";
import { CitasPorCausa } from "./CitasPorCausa.tsx";
import { ErroresPorAgente } from "./ErroresPorAgente.tsx";
import { FiltrosAprendizaje } from "./FiltrosAprendizaje.tsx";
import { NumerosClave } from "./NumerosClave.tsx";
import { LeyendaGrupos } from "./EtiquetaGrupo.tsx";
import { TendenciaErrores } from "./TendenciaErrores.tsx";

export function PanelAprendizaje() {
  const [filtros, setFiltros] = useState<Filtros>({});
  const [resultado, setResultado] = useState<Resultado | null>(null); // null = pidiendo
  const [ultimo, setUltimo] = useState<Aprendizaje | null>(null); // última respuesta buena (se muestra al recargar)
  const [intento, setIntento] = useState(0); // «Reintentar» lo incrementa para volver a pedir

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

  return (
    <section className="aprendizaje" aria-labelledby="titulo-aprendizaje">
      <header className="aprendizaje-cabecera">
        <h2 id="titulo-aprendizaje">Métricas de calidad</h2>
        <p className="aprendizaje-bajada">
          Dónde se equivocó cada agente, qué se repite y cuánto de lo que dicen los carruseles está respaldado por la
          fuente. Todo sale de lo que pasó en los runs, calculado por código.
        </p>
        <LeyendaGrupos />
      </header>

      {ultimo !== null && (
        <FiltrosAprendizaje filtros={filtros} disponibles={ultimo.filtros.disponibles} onCambiar={setFiltros} />
      )}

      <div aria-live="polite" aria-busy={cargando} className={cargando && datos ? "tablero recargando" : "tablero"}>
        {cargando && datos === null && <p className="aprendizaje-estado">Cargando métricas…</p>}

        {resultado !== null && !resultado.ok && (
          <div className="aprendizaje-estado aprendizaje-error" role="alert">
            <p>No se pudieron cargar las métricas: {resultado.error}</p>
            <button type="button" onClick={() => setIntento((n) => n + 1)}>
              Reintentar
            </button>
          </div>
        )}

        {datos && datos.resumen.runs === 0 && (
          <div className="aprendizaje-estado">
            {hayFiltros ? (
              <>
                <p>Ningún run coincide con estos filtros.</p>
                <button type="button" onClick={() => setFiltros({})}>
                  Limpiar filtros
                </button>
              </>
            ) : (
              <p>
                Todavía no hay runs guardados. Cada run real que termine (aprobado, rechazado o sin decisión) suma sus
                métricas aquí.
              </p>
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
            </div>
          </>
        )}
      </div>
    </section>
  );
}
