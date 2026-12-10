/**
 * Lista compacta de errores que se despliega DENTRO de la tarjeta de «Errores que se repiten».
 *
 * El detalle aparece donde la persona tocó (proximidad): sin saltos de pantalla. Abiertos primero, de a 10, con
 * «Solo abiertos» para ir directo a lo que falta arreglar.
 */
import { useState } from "react";
import type { Hallazgo } from "./api.ts";
import { fechaCorta } from "./graficos.ts";

const DE_A = 10;

export function ListaErrores({ hallazgos, id }: { hallazgos: Hallazgo[]; id: string }) {
  const [cantidad, setCantidad] = useState(DE_A);
  const [soloAbiertos, setSoloAbiertos] = useState(false);
  const filas = soloAbiertos ? hallazgos.filter((h) => h.estado === "abierto") : hallazgos;
  const visibles = filas.slice(0, cantidad);
  const quedan = filas.length - visibles.length;
  const hayAbiertos = hallazgos.some((h) => h.estado === "abierto");

  return (
    <div className="lista-errores" id={id}>
      {visibles.length === 0 ? (
        <p className="panel-vacio">No quedan errores abiertos de este tipo.</p>
      ) : (
        <ol className="lista-errores-filas">
          {visibles.map((h, i) => {
            const abierto = h.estado === "abierto";
            return (
              <li key={`${h.run_id}-${i}`} className="lista-errores-fila">
                <span className={abierto ? "estado estado-abierto" : "estado"}>
                  <span aria-hidden="true">{abierto ? "●" : "✓"}</span> {abierto ? "Abierto" : "Corregido"}
                </span>
                <span className="lista-errores-slide">Slide {h.slide ?? "—"}</span>
                <span className="lista-errores-texto">{h.explicacion || "—"}</span>
                <span className="lista-errores-run" title={h.run_id}>
                  {fechaCorta(h.fecha)}
                </span>
              </li>
            );
          })}
        </ol>
      )}
      <div className="lista-errores-pie">
        {quedan > 0 && (
          <button type="button" className="boton boton--secundaria boton--chico" onClick={() => setCantidad((n) => n + DE_A)}>
            Mostrar {Math.min(DE_A, quedan)} más
          </button>
        )}
        {hayAbiertos && (
          <label className="lista-errores-filtro">
            <input
              type="checkbox"
              checked={soloAbiertos}
              onChange={(e) => {
                setSoloAbiertos(e.target.checked);
                setCantidad(DE_A);
              }}
            />
            Solo abiertos
          </label>
        )}
        <span className="lista-errores-cuenta">
          {visibles.length} de {filas.length}
        </span>
      </div>
    </div>
  );
}
