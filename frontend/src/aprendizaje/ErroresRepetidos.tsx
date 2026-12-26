/**
 * «Errores que se repiten» (plan M3.4): el mismo agente con el mismo tipo de error en dos o más runs.
 *
 * Es la lista de qué arreglar primero (ordenada por cuántos runs lo sufrieron). Cada fila muestra ejemplos del
 * revisor y «Ver errores» los despliega en la MISMA tarjeta (sin saltar de pantalla); una abierta a la vez.
 */
import { useState } from "react";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import type { ErrorRepetido, Hallazgo } from "./api.ts";
import { filtrarHallazgos, nombreDimension } from "./graficos.ts";
import { ListaErrores } from "./ListaErrores.tsx";
import { nombreAgente } from "./numeros.ts";

const PRIMEROS = 5; // los que más runs afectaron; el resto, a pedido

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function ErroresRepetidos({
  repetidos,
  hallazgos,
}: {
  repetidos: ErrorRepetido[];
  hallazgos: Hallazgo[];
}) {
  const [todos, setTodos] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null); // clave agente-dimensión desplegada
  const visibles = todos ? repetidos : repetidos.slice(0, PRIMEROS);
  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-repetidos">
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-repetidos">Errores que se repiten</h3>
        <span className="panel-nota">El mismo agente con el mismo error en dos o más piezas: lo primero a arreglar</span>
      </header>

      {repetidos.length === 0 ? (
        <p className="panel-vacio">Ningún error se repitió en dos piezas o más. Aparecen aquí cuando un patrón vuelve.</p>
      ) : (
        <ol className="repetidos">
          {visibles.map((r) => {
            const clave = `${r.agente}-${r.dimension}`;
            const desplegada = abierta === clave;
            const idLista = `errores-${clave}`;
            return (
            <li key={clave} className={desplegada ? "repetido repetido-abierto" : "repetido"}>
              <div className="repetido-cabeza">
                <span className="repetido-nombre">
                  {nombreAgente(r.agente)} · {nombreDimension(r.dimension)}
                </span>
                <span className="repetido-cifras">
                  en {plural(r.runs, "pieza", "piezas")} · {plural(r.veces, "vez", "veces")}
                  {r.abiertos > 0 && <> · {plural(r.abiertos, "quedó abierto", "quedaron abiertos")}</>}
                </span>
                <button
                  type="button"
                  className="boton boton--secundaria boton--chico"
                  aria-expanded={desplegada}
                  aria-controls={idLista}
                  onClick={() => setAbierta(desplegada ? null : clave)}
                >
                  {desplegada ? "Ocultar" : `Ver ${plural(r.veces, "error", "errores")}`}
                  <span aria-hidden="true" className={desplegada ? "flecha-retraer flecha-abierta" : "flecha-retraer"}>
                    {" "}▾
                  </span>
                </button>
              </div>
              {r.ejemplos.length > 0 && (
                <ul className="repetido-ejemplos" aria-label="Ejemplos del revisor">
                  {r.ejemplos.map((e) => (
                    <li key={e}>«{e}»</li>
                  ))}
                </ul>
              )}
              {desplegada && (
                <ListaErrores
                  id={idLista}
                  hallazgos={filtrarHallazgos(hallazgos, { agente: r.agente, dimension: r.dimension })}
                />
              )}
            </li>
            );
          })}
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
