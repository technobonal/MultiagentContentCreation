/**
 * Cabecera del tablero (plan M3): la cifra principal (respaldo de la fuente) y la fila de números clave.
 *
 * Cada número trae su sparkline run a run y la variación contra el run anterior, con flecha y palabra
 * («mejor» / «peor»): la dirección nunca depende solo del color. Cada tarjeta explica qué mide (`title`).
 */
import type { PuntoTendencia, Resumen } from "./api.ts";
import { serie, SERIES, variacion } from "./graficos.ts";
import type { Variacion } from "./graficos.ts";
import { estadoCupo, heroe, tarjetas, textoVariacion } from "./numeros.ts";
import type { Tarjeta } from "./numeros.ts";
import { Sparkline } from "./Sparkline.tsx";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";

function Cambio({ v, unidad }: { v: Variacion | null; unidad: Tarjeta["unidad"] }) {
  if (v === null) return null;
  const clase = v.mejor === null ? "cambio" : v.mejor ? "cambio cambio-mejor" : "cambio cambio-peor";
  const flecha = v.valor > 0 ? "▲" : v.valor < 0 ? "▼" : "■";
  const palabra = v.mejor === null ? "igual" : v.mejor ? "mejor" : "peor";
  return (
    <span className={clase}>
      <span aria-hidden="true">{flecha}</span> {textoVariacion(v.valor, unidad)} · {palabra} que la pieza anterior
    </span>
  );
}

export function NumerosClave({ resumen, tendencia }: { resumen: Resumen; tendencia: PuntoTendencia[] }) {
  const h = heroe(resumen);
  const respaldo = serie(tendencia, SERIES.respaldo);
  const cupo = estadoCupo(tendencia);
  return (
    <div className="cabecera-tablero">
      <section className="tarjeta-panel heroe" title={h.ayuda} aria-label="Respaldo de la fuente" tabIndex={0}>
        <EtiquetaGrupo grupo="llm" />
        <span className="kpi-titulo">Afirmaciones respaldadas por la fuente</span>
        <span className="heroe-valor">{h.valor}</span>
        <span className="kpi-detalle">{h.detalle}</span>
        <Sparkline serie={respaldo} ancho={220} alto={44} />
        <Cambio v={variacion(respaldo, true)} unidad="pp" />
      </section>

      <ul className="kpis" aria-label="Números clave">
        {tarjetas(resumen).map((t) => {
          const s = t.serie ? serie(tendencia, SERIES[t.serie]) : null;
          return (
            <li key={t.id} className={t.ancha ? "kpi kpi-ancha" : "kpi"} title={t.ayuda} tabIndex={0}>
              <EtiquetaGrupo grupo={t.grupo} />
              <span className="kpi-titulo">{t.titulo}</span>
              <span className="kpi-valor">{t.valor}</span>
              <span className="kpi-detalle">{t.detalle}</span>
              {s && <Sparkline serie={s} />}
              {s && <Cambio v={variacion(s, t.subirEsBueno ?? true)} unidad={t.unidad} />}
              {t.id === "tiempo" && cupo && (
                <span className={`kpi-cupo kpi-cupo-${cupo.tono}`} role={cupo.tono === "ok" ? undefined : "status"}>
                  <span aria-hidden="true">{cupo.icono}</span> {cupo.texto}
                </span>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
