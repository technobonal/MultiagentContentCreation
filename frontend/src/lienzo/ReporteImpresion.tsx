/**
 * ReporteImpresion.tsx — M4: «Imprimir reporte». Un botón y una hoja que solo existe al imprimir: qué se publicó,
 * contra qué fuente se verificó cada afirmación (con su cita literal) y qué decidió la persona. Se imprime con el
 * diálogo del navegador (también sirve «Guardar como PDF»). La hoja va directo en <body> para que @media print
 * pueda ocultar la app entera sin tocar su layout. El botón va arriba a la derecha de la barra del run (`destino`),
 * junto al id del run que certifica: mismo lugar que «Imprimir métricas» en Calidad.
 */
import { createPortal } from "react-dom";
import type { Estado } from "../timeline/types.ts";
import { armarReporte } from "./reporte.ts";
import { imprimir } from "../lib/imprimir.ts";

const GRAVEDAD_CLARA = { bloqueante: "grave", mayor: "importante", menor: "leve" } as const;

export function ReporteImpresion({ estado, destino }: { estado: Estado; destino: HTMLElement | null }) {
  const reporte = armarReporte(estado);
  if (!reporte) return null;
  const boton = (
    <button type="button" className="boton boton--secundaria boton--chico boton-imprimir" onClick={() => imprimir("reporte")}>
      🖨 Imprimir reporte
    </button>
  );
  return (
    <>
      {destino && createPortal(boton, destino)}
      {createPortal(
        <article className="reporte-impresion" aria-hidden="true">
          <header>
            <h1>Reporte de verificación</h1>
            <dl>
              <dt>Código</dt>
              <dd>{reporte.runId}</dd>
              <dt>Estado</dt>
              <dd>{reporte.estado}</dd>
              <dt>Verificación</dt>
              <dd>{reporte.sello}</dd>
              <dt>Documento</dt>
              <dd>{reporte.fuente}</dd>
              <dt>Idioma</dt>
              <dd>{reporte.idioma}</dd>
              {reporte.decision && (
                <>
                  <dt>Decisión</dt>
                  <dd>{reporte.decision}</dd>
                </>
              )}
              <dt>Impreso</dt>
              <dd>{new Date().toLocaleString()}</dd>
            </dl>
          </header>
          {reporte.slides.map((s) => (
            <section key={s.slide} className="reporte-slide">
              <h2>Slide {s.slide}</h2>
              {s.textos.map((t) => (
                <p key={t}>{t}</p>
              ))}
              {s.corregido && <p><em>✎ Texto corregido por la persona después de aprobar: no se volvió a comprobar con el documento.</em></p>}
              {s.afirmaciones.length > 0 && (
                <ul>
                  {s.afirmaciones.map((a) => (
                    <li key={a.afirmacion} className={a.ok ? "" : "reporte-falla"}>
                      <strong>{a.ok ? "✓" : "✕"} {a.veredicto}:</strong> {a.afirmacion}
                      {a.cita && <blockquote>«{a.cita}»</blockquote>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
          {reporte.hallazgos.length > 0 && (
            <section className="reporte-slide">
              <h2>Errores que encontró el revisor</h2>
              <ul>
                {reporte.hallazgos.map((h, i) => (
                  <li key={i} className={h.abierto ? "reporte-falla" : ""}>
                    <strong>
                      {h.abierto ? "Abierto" : "Corregido"} · {GRAVEDAD_CLARA[h.gravedad]}
                      {h.slide !== null && ` · slide ${h.slide}`}:
                    </strong>{" "}
                    {h.explicacion}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>,
        document.body,
      )}
    </>
  );
}
