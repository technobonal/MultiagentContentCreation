/**
 * «Errores por run» (plan M3.5): línea de una sola serie con un lavado debajo, mira vertical y tooltip.
 *
 * La mira se engancha al run más cercano al puntero (nadie apunta a una línea de 2 px). El tooltip mejora pero
 * no oculta nada: la tabla «Ver los datos» tiene los mismos valores, y con el teclado se recorren los runs.
 */
import { useEffect, useRef, useState } from "react";
import type { PuntoTendencia } from "./api.ts";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import { fechaCorta, lineaTendencia, serie, SERIES } from "./graficos.ts";

const ALTO = 220;

/** Ancho real del contenedor: el SVG se dibuja a 1:1 para que el texto de los ejes no se agrande ni achique. */
function useAncho(inicial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [ancho, setAncho] = useState(inicial);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const obs = new ResizeObserver(([e]) => {
      if (e) setAncho(Math.max(240, Math.round(e.contentRect.width)));
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);
  return [ref, ancho] as const;
}

export function TendenciaErrores({ tendencia }: { tendencia: PuntoTendencia[] }) {
  const [activo, setActivo] = useState<number | null>(null);
  const [ref, ANCHO] = useAncho(640);
  const linea = lineaTendencia(serie(tendencia, SERIES.errores), ANCHO, ALTO);
  const p = activo === null ? null : linea.puntos.find((q) => q.indice === activo) ?? null;
  const run = activo === null ? null : tendencia[activo] ?? null;

  if (tendencia.length < 2) {
    return (
      <section className="tarjeta-panel" aria-labelledby="titulo-tendencia">
        <header className="panel-cabecera">
          <EtiquetaGrupo grupo="llm" />
          <h3 id="titulo-tendencia">Errores por pieza</h3>
        </header>
        <p className="panel-vacio">La tendencia aparece desde la segunda pieza guardada.</p>
      </section>
    );
  }

  const camino = linea.puntos.map((q, i) => `${i === 0 ? "M" : "L"}${q.x},${q.y}`).join(" ");
  const primero = linea.puntos[0];
  const ultimo = linea.puntos[linea.puntos.length - 1];
  const area = primero && ultimo ? `${camino} L${ultimo.x},${linea.base} L${primero.x},${linea.base} Z` : "";

  function mover(e: React.PointerEvent<SVGSVGElement>) {
    const caja = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - caja.left) / caja.width) * ANCHO;
    let cerca = linea.puntos[0];
    for (const q of linea.puntos) if (cerca && Math.abs(q.x - x) < Math.abs(cerca.x - x)) cerca = q;
    setActivo(cerca ? cerca.indice : null);
  }

  function teclado(e: React.KeyboardEvent<SVGSVGElement>) {
    const indices = linea.puntos.map((q) => q.indice);
    const pos = activo === null ? -1 : indices.indexOf(activo);
    if (e.key === "ArrowRight") setActivo(indices[Math.min(pos + 1, indices.length - 1)] ?? null);
    else if (e.key === "ArrowLeft") setActivo(indices[Math.max(pos - 1, 0)] ?? null);
    else return;
    e.preventDefault();
  }

  return (
    <section className="tarjeta-panel" aria-labelledby="titulo-tendencia">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-tendencia">Errores por pieza</h3>
        <span className="panel-nota">Cuántos errores abrió el revisor en cada pieza, de la más vieja a la más nueva</span>
      </header>
      <div className="grafico" ref={ref}>
        <svg
          viewBox={`0 0 ${ANCHO} ${ALTO}`}
          className="grafico-svg"
          role="img"
          aria-label="Errores por pieza. Usa las flechas izquierda y derecha para recorrer las piezas."
          tabIndex={0}
          onPointerMove={mover}
          onPointerLeave={() => setActivo(null)}
          onKeyDown={teclado}
          onBlur={() => setActivo(null)}
        >
          {linea.marcas.map((m) => (
            <g key={m.valor}>
              <line className="grafico-grilla" x1={32} x2={ANCHO - 12} y1={m.y} y2={m.y} />
              <text className="grafico-eje" x={26} y={m.y + 4} textAnchor="end">
                {m.valor}
              </text>
            </g>
          ))}
          <path className="grafico-area" d={area} />
          <path className="grafico-linea" d={camino} />
          {p && <line className="grafico-mira" x1={p.x} x2={p.x} y1={12} y2={linea.base} />}
          {linea.puntos.map((q) => (
            <circle key={q.indice} className="grafico-punto" cx={q.x} cy={q.y} r={q.indice === activo ? 6 : 4} />
          ))}
          {ultimo && (
            <text className="grafico-rotulo" x={ultimo.x} y={ultimo.y - 12} textAnchor="end">
              {ultimo.valor}
            </text>
          )}
          {primero && (
            <text className="grafico-eje" x={primero.x} y={ALTO - 6} textAnchor="start">
              {fechaCorta(tendencia[primero.indice]?.fecha ?? "")}
            </text>
          )}
          {ultimo && (
            <text className="grafico-eje" x={ultimo.x} y={ALTO - 6} textAnchor="end">
              {fechaCorta(tendencia[ultimo.indice]?.fecha ?? "")}
            </text>
          )}
        </svg>
        {p && run && (
          <div
            className="tooltip"
            role="status"
            style={{ left: `${(p.x / ANCHO) * 100}%`, top: `${(p.y / ALTO) * 100}%` }}
          >
            <strong>{p.valor === 1 ? "1 error" : `${p.valor} errores`}</strong>
            <span>
              {run.abiertos === 1 ? "1 abierto" : `${run.abiertos} abiertos`} ·{" "}
              {run.citas_descartadas === 1 ? "1 cita descartada" : `${run.citas_descartadas} citas descartadas`}
            </span>
            <span className="tooltip-sub">
              {fechaCorta(run.fecha)} · {run.fuente} · {run.run_id}
            </span>
          </div>
        )}
      </div>
      <details className="ver-datos">
        <summary className="boton-mas">Ver los datos</summary>
        {/* Se desplaza dentro de la tarjeta: en el celular la tabla (7 columnas) no ensancha la página. */}
        <div className="tabla-desplazable">
          <table>
            <thead>
              <tr>
                <th scope="col">Pieza</th>
                <th scope="col">Fecha</th>
                <th scope="col">Fuente</th>
                <th scope="col">Errores</th>
                <th scope="col">Abiertos</th>
                <th scope="col">Citas descartadas</th>
                <th scope="col">Decisión</th>
              </tr>
            </thead>
            <tbody>
              {tendencia.map((t) => (
                <tr key={t.run_id}>
                  <td>{t.run_id}</td>
                  <td>{fechaCorta(t.fecha)}</td>
                  <td>{t.fuente}</td>
                  <td>{t.hallazgos}</td>
                  <td>{t.abiertos}</td>
                  <td>{t.citas_descartadas}</td>
                  <td>{t.decision.replace("_", " ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
