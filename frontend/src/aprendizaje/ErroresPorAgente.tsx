/**
 * «Dónde se equivoca cada agente» (plan M3.4): lista de medidores, un renglón por agente, escala común.
 *
 * Énfasis: lo abierto (lo que el agente NO supo arreglar) va en el acento; lo corregido, en gris de contexto.
 * Cada barra dice nombre, cantidades y tipo de error principal en su nombre accesible y en el tooltip.
 */
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { FilaAgente } from "./api.ts";
import { filasAgentes, nombreDimension } from "./graficos.ts";

export function ErroresPorAgente({ filas }: { filas: FilaAgente[] }) {
  const barras = filasAgentes(filas);
  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-agentes">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-agentes">Dónde se equivoca cada agente</h3>
        <ul className="leyenda" aria-label="Leyenda">
          <li>
            <span className="muestra muestra-abiertos" aria-hidden="true" /> Quedó abierto
          </li>
          <li>
            <span className="muestra muestra-corregidos" aria-hidden="true" /> Lo corrigió solo
          </li>
        </ul>
      </header>

      {barras.length === 0 ? (
        <p className="panel-vacio">El revisor no abrió errores en estas piezas.</p>
      ) : (
        <ol className="medidores">
          {barras.map((b) => {
            const descripcion =
              `${b.nombre}: ${b.total} errores, ${b.abiertos} abiertos y ${b.corregidos} corregidos` +
              (b.dimensionPrincipal ? `; sobre todo de ${nombreDimension(b.dimensionPrincipal)}` : "") +
              (b.rechazos > 0 ? `; ${b.rechazos} rechazo(s) tuyos` : "");
            return (
              <li key={b.agente} className="medidor" title={descripcion} aria-label={descripcion}>
                <span className="medidor-nombre">
                  {b.nombre}
                  {b.dimensionPrincipal && (
                    <span className="medidor-sub">sobre todo {nombreDimension(b.dimensionPrincipal)}</span>
                  )}
                </span>
                <span className="medidor-pista" aria-hidden="true">
                  {b.abiertos > 0 && <span className="segmento segmento-abiertos" style={{ width: `${b.anchoAbiertos * 100}%` }} />}
                  {b.corregidos > 0 && (
                    <span className="segmento segmento-corregidos" style={{ width: `${b.anchoCorregidos * 100}%` }} />
                  )}
                </span>
                <span className="medidor-cifra">{b.total}</span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
