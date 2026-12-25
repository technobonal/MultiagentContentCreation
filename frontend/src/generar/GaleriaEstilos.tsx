/**
 * GaleriaEstilos.tsx — E1 · Elegir el estilo del Reel.
 *
 * UX: un dropdown escondería justo lo que se elige (cómo se ve). En el formulario van las tarjetas destacadas (la
 * elegida siempre a la vista) y, si hay más estilos, «Más estilos (N)» abre una galería con filtros por tono.
 * La galería es un <dialog> nativo: foco atrapado, Escape para cerrar y fondo inerte sin código propio; en celular
 * sube como hoja desde abajo. Elegir es un toque: elige, cierra y la vista previa del panel muestra el estilo.
 */
import { useRef, useState } from "react";
import { CATALOGO_ESTILOS, type FichaEstilo, type Tono } from "@video/estilos/catalogo";
import { estilosDestacados, filtrarPorTono, hayMasEstilos, ordenarPorPublicacion, tonosDisponibles } from "./galeriaEstilos.ts";
import { recomendada, type Publicacion } from "./publicacion.ts";

interface Props {
  elegido: string;
  onElegir: (id: FichaEstilo["id"]) => void;
  catalogo?: readonly FichaEstilo[];
  /** R3: con un tipo de publicación, los estilos que le van se marcan ★ y van primero. */
  publicacion?: Publicacion | undefined;
  /** RV3i: todas las tarjetas a la vista (hay lugar y es la decisión principal), sin «Más estilos». */
  todos?: boolean;
  /** RV3j: los que combinan con la pieza van primero y lo dicen (`textoIdeal`). */
  combinan?: readonly string[];
  textoIdeal?: string;
}

function Tarjeta({ ficha, elegida, nombre, ideal, textoIdeal = "Recomendado", onElegir }: {
  textoIdeal?: string | undefined;
  ficha: FichaEstilo; elegida: boolean; nombre: string; ideal: boolean; onElegir: () => void;
}) {
  return (
    <label className={elegida ? "estilo-reel estilo-reel-elegido" : "estilo-reel"}>
      <input type="radio" name={nombre} checked={elegida} onChange={onElegir} />
      <span className={`estilo-reel-muestra estilo-reel-muestra--${ficha.id}`} aria-hidden="true" />
      <span className="estilo-reel-nombre">{ficha.nombre}</span>
      {ideal && <span className="estilo-reel-ideal">★ {textoIdeal}</span>}
      <span className="estilo-reel-desc">{ficha.descripcion}</span>
    </label>
  );
}

const NINGUNO: readonly string[] = [];

export function GaleriaEstilos({ elegido, onElegir, catalogo: completo = CATALOGO_ESTILOS, publicacion, todos = false, combinan = NINGUNO, textoIdeal }: Props) {
  const ideal = (f: FichaEstilo) => combinan.includes(f.id) || recomendada(f, publicacion);
  const puesto = (f: FichaEstilo) => (combinan.includes(f.id) ? combinan.indexOf(f.id) : combinan.length);
  const catalogo = [...ordenarPorPublicacion(completo, publicacion)].sort((a, b) => puesto(a) - puesto(b));
  const dialogo = useRef<HTMLDialogElement>(null);
  const [tono, setTono] = useState<Tono | null>(null);
  const tonos = tonosDisponibles(catalogo);
  const conGaleria = !todos && hayMasEstilos(catalogo);
  const cerrar = () => dialogo.current?.close();

  return (
    <>
      <div className="estilos-reel" role="radiogroup" aria-label="Estilo del video">
        {(todos ? catalogo : estilosDestacados(catalogo, elegido)).map((f) => (
          <Tarjeta key={f.id} ficha={f} elegida={f.id === elegido} ideal={ideal(f)} textoIdeal={textoIdeal} nombre="estilo-reel" onElegir={() => onElegir(f.id)} />
        ))}
      </div>
      {conGaleria && (
        <button
          type="button"
          className="mas-estilos"
          aria-haspopup="dialog"
          onClick={() => dialogo.current?.showModal?.()}
        >
          Más estilos ({catalogo.length}) ›
        </button>
      )}

      {conGaleria && (
        <dialog
          ref={dialogo}
          className="galeria-estilos"
          aria-labelledby="galeria-estilos-titulo"
          // Un clic en el fondo (fuera de la hoja) cierra, como en cualquier hoja modal.
          onClick={(ev) => ev.target === ev.currentTarget && cerrar()}
        >
          <div className="galeria-estilos-hoja">
            <header className="galeria-estilos-cabecera">
              <h2 id="galeria-estilos-titulo">Elige un estilo</h2>
              <button type="button" className="boton-icono" aria-label="Cerrar" onClick={cerrar}>✕</button>
            </header>
            <div className="galeria-estilos-tonos" role="group" aria-label="Filtrar por tono">
              {[{ id: null, nombre: "Todos" } as const, ...tonos].map((t) => (
                <button
                  key={t.id ?? "todos"}
                  type="button"
                  className={tono === t.id ? "chip-tono chip-tono-activo" : "chip-tono"}
                  aria-pressed={tono === t.id}
                  onClick={() => setTono(t.id)}
                >
                  {t.nombre}
                </button>
              ))}
            </div>
            <div className="galeria-estilos-grilla" role="radiogroup" aria-label="Todos los estilos">
              {filtrarPorTono(catalogo, tono).map((f) => (
                <Tarjeta
                  key={f.id}
                  ficha={f}
                  elegida={f.id === elegido}
                  ideal={ideal(f)}
                  textoIdeal={textoIdeal}
                  nombre="estilo-galeria"
                  onElegir={() => {
                    onElegir(f.id);
                    cerrar();
                  }}
                />
              ))}
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
