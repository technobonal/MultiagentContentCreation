/**
 * SD1f · «Mis carruseles»: los carruseles anteriores, listos para abrir con un toque (reemplaza «Ver un run por su ID»).
 *
 * Fila entera tocable (≥ 44 px). El estado va con palabra y punto de color, nunca solo color. Lo que espera tu
 * decisión se destaca: es lo único que pide una acción. Muestra 5 y deja ver el resto. Sin carruseles, no aparece.
 * Se retrae con «Ocultar» y lo recuerda en el navegador (quien solo quiere crear no la ve cada vez).
 */
import { useEffect, useState } from "react";
import { fechaCorta } from "../aprendizaje/graficos.ts";
import { estadoCarrusel, nombreFuente, pedirMisCarruseles, textoRespaldo } from "./misCarruseles.ts";
import type { Carrusel } from "./misCarruseles.ts";

const PRIMEROS = 5;
const CLAVE_PLEGADO = "fidalia.mis-carruseles.plegado";

export function MisCarruseles({ onAbrir }: { onAbrir: (runId: string) => void }) {
  const [lista, setLista] = useState<Carrusel[] | null>(null);
  const [todos, setTodos] = useState(false);
  const [abierto, setAbierto] = useState(() => globalThis.localStorage?.getItem(CLAVE_PLEGADO) !== "1");

  function alternar() {
    globalThis.localStorage?.setItem(CLAVE_PLEGADO, abierto ? "1" : "0");
    setAbierto(!abierto);
  }

  useEffect(() => {
    let vigente = true;
    void pedirMisCarruseles().then((l) => vigente && setLista(l));
    return () => {
      vigente = false;
    };
  }, []);

  if (!lista || lista.length === 0) return null;
  const visibles = todos ? lista : lista.slice(0, PRIMEROS);

  return (
    <section className="mis-carruseles" aria-labelledby="titulo-mis-carruseles">
      <header className="mis-carruseles-cabecera">
        <h2 id="titulo-mis-carruseles">Mis carruseles</h2>
        <span className="mis-carruseles-cuenta">{lista.length}</span>
        <button
          type="button"
          className="boton boton--sutil boton--chico boton-retraer"
          aria-expanded={abierto}
          aria-controls="lista-mis-carruseles"
          onClick={alternar}
        >
          {abierto ? "Ocultar" : "Mostrar"}
          <span aria-hidden="true" className={abierto ? "flecha-retraer flecha-abierta" : "flecha-retraer"}>
            ▾
          </span>
        </button>
      </header>
      <div id="lista-mis-carruseles" className="mis-carruseles-cuerpo" hidden={!abierto}>
      <ol className="mis-carruseles-lista">
        {visibles.map((c) => {
          const estado = estadoCarrusel(c.estado);
          const respaldo = textoRespaldo(c);
          return (
            <li key={c.run_id}>
              <button
                type="button"
                className={`carrusel-fila carrusel-${estado.tono}`}
                onClick={() => onAbrir(c.run_id)}
                title={c.run_id}
              >
                <span className="carrusel-principal">
                  <span className="carrusel-fuente">{nombreFuente(c.fuente)}</span>
                  <span className="carrusel-detalle">
                    {c.fecha ? fechaCorta(c.fecha) : "—"}
                    {respaldo && <> · {respaldo}</>}
                  </span>
                </span>
                <span className="carrusel-estado">
                  <span className="carrusel-punto" aria-hidden="true" />
                  {estado.texto}
                </span>
                <span className="carrusel-flecha" aria-hidden="true">
                  →
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {lista.length > PRIMEROS && (
        <button type="button" className="boton boton--sutil boton--chico" onClick={() => setTodos((v) => !v)}>
          {todos ? "Mostrar menos" : `Ver los ${lista.length}`}
        </button>
      )}
      </div>
    </section>
  );
}
