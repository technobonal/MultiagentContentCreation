/**
 * «Detalle de errores» (plan M3.4, drill-down): cada error que abrió el revisor, con su explicación.
 *
 * Se llega desde «Errores que se repiten» (o desde un agente) con una selección; el chip la muestra y se quita
 * con un toque. Los abiertos van primero. Muestra 20 y deja pedir el resto (la tabla no se vuelve eterna).
 *
 * El panel se retrae con «Ocultar» (empieza cerrado para que el tablero no sea eterno) y se abre solo al elegir
 * un error repetido: el botón dice cuántos errores hay adentro.
 */
import { forwardRef, useEffect, useState } from "react";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { Hallazgo } from "./api.ts";
import { fechaCorta, filtrarHallazgos, nombreDimension } from "./graficos.ts";
import type { Seleccion } from "./graficos.ts";
import { nombreAgente } from "./numeros.ts";

const PRIMEROS = 20;

export const DetalleErrores = forwardRef<
  HTMLElement,
  { hallazgos: Hallazgo[]; seleccion: Seleccion | null; onQuitar: () => void }
>(function DetalleErrores({ hallazgos, seleccion, onQuitar }, ref) {
  const [todos, setTodos] = useState(false);
  const [abierto, setAbierto] = useState(false);
  // Elegir un error repetido abre el panel (para eso se eligió).
  useEffect(() => {
    if (seleccion) setAbierto(true);
  }, [seleccion]);
  const filas = filtrarHallazgos(hallazgos, seleccion);
  const visibles = todos ? filas : filas.slice(0, PRIMEROS);
  // Lo que fija la selección no se repite en cada fila: ya lo dice el chip.
  const verAgente = !seleccion;
  const verTipo = !seleccion?.dimension;

  return (
    <section className="tarjeta-panel" aria-labelledby="titulo-detalle" ref={ref} tabIndex={-1}>
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-detalle">Detalle de errores</h3>
        {seleccion ? (
          <button type="button" className="chip-seleccion" onClick={onQuitar} aria-label="Quitar la selección y ver todos">
            {nombreAgente(seleccion.agente)}
            {seleccion.dimension && ` · ${nombreDimension(seleccion.dimension)}`}
            <span aria-hidden="true"> ✕</span>
          </button>
        ) : (
          <span className="panel-nota">Todos los errores; elegí uno repetido para filtrar</span>
        )}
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
                {verAgente && <th scope="col">Agente</th>}
                {verTipo && <th scope="col">Tipo</th>}
                <th scope="col">Slide</th>
                <th scope="col">Qué dijo el revisor</th>
                <th scope="col">Run</th>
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
                  {verAgente && <td data-etiqueta="Agente">{nombreAgente(h.responsable)}</td>}
                  {verTipo && <td data-etiqueta="Tipo">{nombreDimension(h.dimension)}</td>}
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
});
