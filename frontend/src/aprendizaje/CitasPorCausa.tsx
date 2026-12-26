/**
 * «Por qué se descartaron las citas» (plan M3.5, sección recuperación): una barra segmentada alta con las causas.
 *
 * La búsqueda (el slide no recibió el fragmento correcto) es un problema de RECUPERACIÓN; «el modelo citó algo que
 * no está» es del LLM. La leyenda nombra las partes con su número; la barra muestra el % solo donde entra.
 */
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { Resumen } from "./api.ts";
import { partesCitas } from "./graficos.ts";

// Por debajo de esta fracción el % no entra en el bloque: queda en la leyenda y en el nombre accesible.
const FRACCION_CON_ETIQUETA = 0.12;

export function CitasPorCausa({ resumen }: { resumen: Resumen }) {
  const partes = partesCitas(resumen);
  const total = partes.reduce((s, p) => s + p.valor, 0);
  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-citas">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="mixta" />
        <h3 id="titulo-citas">Por qué se descartaron las citas</h3>
      </header>
      {partes.length === 0 ? (
        <p className="panel-vacio">
          {resumen.citas_descartadas > 0
            ? `${resumen.citas_descartadas} cita(s) descartada(s) en piezas anteriores a esta medición: la causa no quedó registrada.`
            : "Ninguna cita descartada: todas fueron literales."}
        </p>
      ) : (
        <>
          <div
            className="segmentada"
            role="img"
            aria-label={partes.map((p) => `${p.nombre}: ${p.valor} de ${total}`).join("; ")}
          >
            {partes.map((p) => (
              <span
                key={p.id}
                className={`bloque serie-${p.serie}`}
                style={{ flexGrow: p.valor }}
                title={`${p.nombre}: ${p.valor} (${Math.round(p.fraccion * 100)} %)`}
              >
                {p.fraccion >= FRACCION_CON_ETIQUETA ? `${Math.round(p.fraccion * 100)} %` : ""}
              </span>
            ))}
          </div>
          <ul className="leyenda leyenda-columna">
            {partes.map((p) => (
              <li key={p.id}>
                <span className={`muestra serie-${p.serie}`} aria-hidden="true" />
                {p.nombre}
                <span className="leyenda-cifra">{p.valor}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
