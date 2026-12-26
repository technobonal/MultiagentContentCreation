/**
 * «Todos los errores» (plan M3.4): cada error que abrió el revisor, sin filtrar, con su explicación.
 *
 * El detalle de un error repetido se despliega en su propia tarjeta (ListaErrores); este panel queda al final,
 * plegado, para recorrer todo. Los abiertos van primero; muestra 20 y deja pedir el resto.
 */
import { useState } from "react";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { Hallazgo } from "./api.ts";
import { fechaCorta, filtrarHallazgos, nombreDimension } from "./graficos.ts";
import { nombreAgente } from "./numeros.ts";

const PRIMEROS = 20;

export function DetalleErrores({ hallazgos }: { hallazgos: Hallazgo[] }) {
  const [todos, setTodos] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const filas = filtrarHallazgos(hallazgos, null);
  const visibles = todos ? filas : filas.slice(0, PRIMEROS);

  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-detalle">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-detalle">Todos los errores</h3>
        <span className="panel-nota">Sin filtrar, los abiertos primero</span>
        <button
          type="button"
          className="boton boton--sutil boton--chico boton-retraer"
          aria-expanded={abierto}
          aria-controls="contenido-detalle"
          onClick={() => setAbierto((v) => !v)}
        >
          {abierto ? "Ocultar" : `Mostrar ${filas.length === 1 ? "1 error" : `los ${filas.length} errores`}`}
          <span aria-hidden="true" className={abierto ? "flecha-retraer flecha-abierta" : "flecha-retraer"}>
            ▾
          </span>
        </button>
      </header>

      <div id="contenido-detalle" hidden={!abierto}>
      {filas.length === 0 ? (
        <p className="panel-vacio">No hay errores para mostrar.</p>
      ) : (
        <div className="tabla-desplazable">
          <table className="tabla-detalle">
            <thead>
              <tr>
                <th scope="col">Estado</th>
                <th scope="col">Agente</th>
                <th scope="col">Tipo</th>
                <th scope="col">Slide</th>
                <th scope="col">Qué dijo el revisor</th>
                <th scope="col">Pieza</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((h, i) => (
                <tr key={`${h.run_id}-${i}`}>
                  <td data-etiqueta="Estado">
                    <span className={h.estado === "abierto" ? "estado estado-abierto" : "estado"}>
                      <span aria-hidden="true">{h.estado === "abierto" ? "●" : "✓"}</span>{" "}
                      {h.estado === "abierto" ? "Abierto" : "Corregido"}
                    </span>
                  </td>
                  <td data-etiqueta="Agente">{nombreAgente(h.responsable)}</td>
                  <td data-etiqueta="Tipo">{nombreDimension(h.dimension)}</td>
                  <td data-etiqueta="Slide">{h.slide ?? "—"}</td>
                  <td className="tabla-explicacion">{h.explicacion || "—"}</td>
                  <td className="tabla-run">
                    {fechaCorta(h.fecha)}
                    <span>{h.run_id}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {filas.length > PRIMEROS && (
        <button type="button" className="boton boton--secundaria boton--chico boton-mas" onClick={() => setTodos((v) => !v)}>
          {todos ? "Mostrar menos" : `Mostrar los ${filas.length}`}
        </button>
      )}
      </div>
    </section>
  );
}
