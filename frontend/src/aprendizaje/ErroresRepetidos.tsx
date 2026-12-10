/**
 * «Errores que se repiten» (plan M3.4): el mismo agente con el mismo tipo de error en dos o más runs.
 *
 * Es la lista de qué arreglar primero (ordenada por cuántos runs lo sufrieron). Cada fila muestra ejemplos del
 * revisor y un botón para ver todos esos errores en «Detalle de errores».
 */
import { useState } from "react";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { ErrorRepetido } from "./api.ts";
import { nombreDimension } from "./graficos.ts";
import type { Seleccion } from "./graficos.ts";
import { nombreAgente } from "./numeros.ts";

const PRIMEROS = 5; // los que más runs afectaron; el resto, a pedido

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function ErroresRepetidos({
  repetidos,
  onElegir,
}: {
  repetidos: ErrorRepetido[];
  onElegir: (sel: Seleccion) => void;
}) {
  const [todos, setTodos] = useState(false);
  const visibles = todos ? repetidos : repetidos.slice(0, PRIMEROS);
  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-repetidos">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-repetidos">Errores que se repiten</h3>
        <span className="panel-nota">El mismo agente con el mismo error en dos o más runs: lo primero a arreglar</span>
      </header>

      {repetidos.length === 0 ? (
        <p className="panel-vacio">Ningún error se repitió en dos runs o más. Aparecen acá cuando un patrón vuelve.</p>
      ) : (
        <ol className="repetidos">
          {visibles.map((r) => (
            <li key={`${r.agente}-${r.dimension}`} className="repetido">
              <div className="repetido-cabeza">
                <span className="repetido-nombre">
                  {nombreAgente(r.agente)} · {nombreDimension(r.dimension)}
                </span>
                <span className="repetido-cifras">
                  en {plural(r.runs, "run", "runs")} · {plural(r.veces, "vez", "veces")}
                  {r.abiertos > 0 && <> · {plural(r.abiertos, "quedó abierto", "quedaron abiertos")}</>}
                </span>
                <button
                  type="button"
                  className="boton boton--secundaria boton--chico"
                  onClick={() => onElegir({ agente: r.agente, dimension: r.dimension })}
                >
                  Ver {plural(r.veces, "error", "errores")}
                </button>
              </div>
              {r.ejemplos.length > 0 && (
                <ul className="repetido-ejemplos" aria-label="Ejemplos del revisor">
                  {r.ejemplos.map((e) => (
                    <li key={e}>«{e}»</li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
      {repetidos.length > PRIMEROS && (
        <button type="button" className="boton boton--secundaria boton--chico boton-mas" onClick={() => setTodos((v) => !v)}>
          {todos ? "Mostrar menos" : `Mostrar los ${repetidos.length}`}
        </button>
      )}
    </section>
  );
}
