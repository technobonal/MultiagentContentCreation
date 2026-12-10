/**
 * «Tokens por carrusel»: promedio por agente, con la parte que sirvió el caché de Groq en gris.
 *
 * Sirve para decidir dónde recortar (el agente que más consume) y para estimar el costo por carrusel. Un caché
 * bajo avisa que algún prompt cambia entre llamadas y Groq cobra de nuevo lo repetido.
 */
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { PuntoTendencia } from "./api.ts";
import { tokensPorAgente } from "./tokens.ts";
import type { Reparto as DatosReparto } from "./tokens.ts";

const numero = (n: number) => n.toLocaleString("es-AR");

/** Primera pasada contra correcciones: si las lecciones mejoran el primer borrador, la parte de correcciones baja. */
function Reparto({ reparto }: { reparto: DatosReparto | null }) {
  if (reparto === null) {
    return (
      <p className="tokens-reparto-vacio">
        Primera pasada contra correcciones: se mide desde el próximo carrusel.
      </p>
    );
  }
  const pct = Math.round(reparto.fraccionCorrecciones * 100);
  const descripcion =
    `Primera pasada ~${numero(reparto.primera)} tokens; correcciones ~${numero(reparto.correcciones)} (${pct} %)`;
  return (
    <div className="tokens-reparto">
      <p className="tokens-reparto-titulo">
        Primera pasada contra correcciones
        <span className="tokens-base"> ({reparto.runs} carrusel{reparto.runs === 1 ? "" : "es"})</span>
      </p>
      <span className="medidor-pista" role="img" aria-label={descripcion} title={descripcion}>
        <span className="segmento serie-3" style={{ width: `${100 - pct}%` }} />
        <span className="segmento segmento-abiertos" style={{ width: `${pct}%` }} />
      </span>
      <ul className="leyenda">
        <li>
          <span className="muestra serie-3" aria-hidden="true" /> Primera pasada
          <span className="leyenda-cifra">~{numero(reparto.primera)}</span>
        </li>
        <li>
          <span className="muestra muestra-abiertos" aria-hidden="true" /> Correcciones
          <span className="leyenda-cifra">~{numero(reparto.correcciones)} · {pct} %</span>
        </li>
      </ul>
    </div>
  );
}

export function TokensPorCarrusel({ tendencia }: { tendencia: PuntoTendencia[] }) {
  const t = tokensPorAgente(tendencia);
  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-tokens">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="operacion" />
        <h3 id="titulo-tokens">Tokens por carrusel</h3>
        <ul className="leyenda" aria-label="Leyenda">
          <li>
            <span className="muestra segmento-tokens" aria-hidden="true" /> Nuevos
          </li>
          <li>
            <span className="muestra segmento-corregidos" aria-hidden="true" /> Desde el caché
          </li>
        </ul>
      </header>

      {t.runs === 0 ? (
        <p className="panel-vacio">Sin medir todavía: llega con los próximos carruseles.</p>
      ) : (
        <>
          <p className="tokens-total">
            <strong>~{numero(t.promedio)}</strong> tokens en promedio
            {t.fraccionCache !== null && <> · {Math.round(t.fraccionCache * 100)} % desde el caché</>}
            <span className="tokens-base"> ({t.runs} carrusel{t.runs === 1 ? "" : "es"})</span>
          </p>
          <ol className="medidores">
            {t.filas.map((f) => {
              const descripcion = `${f.nombre}: ~${numero(f.promedio)} tokens por carrusel, ${numero(f.cache)} desde el caché`;
              return (
                <li key={f.etapa} className="medidor" title={descripcion} aria-label={descripcion}>
                  <span className="medidor-nombre">{f.nombre}</span>
                  <span className="medidor-pista" aria-hidden="true">
                    {f.anchoNuevos > 0 && (
                      <span className="segmento segmento-tokens" style={{ width: `${f.anchoNuevos * 100}%` }} />
                    )}
                    {f.anchoCache > 0 && (
                      <span className="segmento segmento-corregidos" style={{ width: `${f.anchoCache * 100}%` }} />
                    )}
                  </span>
                  <span className="medidor-cifra">{numero(f.promedio)}</span>
                </li>
              );
            })}
          </ol>
          <Reparto reparto={t.reparto} />
        </>
      )}
    </section>
  );
}
