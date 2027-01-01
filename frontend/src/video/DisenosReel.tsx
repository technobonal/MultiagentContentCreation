/**
 * DisenosReel.tsx — DR1 · «¿Cómo quieres tu Reel?»: el elegido en grande y los diez a la vista (maqueta aprobada por Frank,
 * 2027-01-01).
 *
 * Design thinking: una sola decisión. Cada diseño se ve con el título y las fotos de la pieza (no un dibujo de muestra);
 * tocarlo lo pone en grande, con su ▶ para verlo en movimiento. El nombre y la descripción salen solo del elegido: diez a la vez cansaban.
 * La letra y la música no están acá: se cambian después, con el Reel armado al lado.
 */
import { lazy, Suspense, useMemo, type ReactNode } from "react";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import type { Estilo, Guion } from "@video/guion";
import type { Estado } from "../timeline/types.ts";
import { conLetra, guionDesdeEstado } from "./guionDesdeEstado.ts";
import { conFotos, type FotosReel, type NombrePieza } from "./reelAPedido.ts";

const VistaDiseno = lazy(() => import("./VistaDiseno.tsx"));

/** Los diez, con los que combinan con la pieza primero. */
export const enOrden = (combinan: readonly Estilo[]) => [
  ...combinan.flatMap((id) => CATALOGO_ESTILOS.find((f) => f.id === id) ?? []),
  ...CATALOGO_ESTILOS.filter((f) => !combinan.includes(f.id)),
];

/** Mientras carga (o si la pieza no tiene textos), la muestra dibujada del formulario. */
function Vista({ estilo, guion, quieto }: { estilo: Estilo; guion: Guion | null | undefined; quieto?: boolean }) {
  const muestra = <span className={`estilo-reel-muestra estilo-reel-muestra--${estilo}`} />;
  return guion ? <Suspense fallback={muestra}><VistaDiseno guion={guion} quieto={quieto} /></Suspense> : muestra;
}

export function DisenosReel({ estado, nombre, combinan, elegido, fotos, onElegir, children }: {
  estado: Estado;
  nombre: NombrePieza;
  combinan: readonly Estilo[];
  elegido: Estilo;
  fotos: FotosReel | undefined; // las de la elección actual (sin definir = las de la pieza)
  onElegir: (estilo: Estilo) => void;
  children?: ReactNode; // DR2: lo que sigue a la elección (las fotos y el botón), en la misma columna
}) {
  const fichas = useMemo(() => enOrden(combinan), [combinan]);
  const guiones = useMemo(
    () => new Map(fichas.map((f) => {
      const g = guionDesdeEstado(estado, f.id);
      return [f.id, g && conLetra(conFotos(g, fotos), estado)];
    })),
    [estado, fichas, fotos],
  );
  const ficha = fichas.find((f) => f.id === elegido)!;
  return (
    <div className="disenos-reel">
      {/* La clave lo deja quieto en su portada al cambiar de diseño: se mueve al tocar ▶. */}
      <div className="disenos-reel-marco">
        <div key={elegido} className="disenos-reel-vista">
          <Vista estilo={elegido} guion={guiones.get(elegido)} />
        </div>
        <p className="disenos-reel-pie">Así se verá tu Reel</p>
      </div>
      <div className="disenos-reel-columna">
      <div className="disenos-reel-eleccion">
        <p className="disenos-reel-pista" id="disenos-reel-pista">Toca un diseño</p>
        <div className="disenos-reel-grilla" role="radiogroup" aria-labelledby="disenos-reel-pista">
          {fichas.map((f) => (
            <label key={f.id} className={f.id === elegido ? "diseno-reel diseno-reel--elegido" : "diseno-reel"} title={f.nombre}>
              <input type="radio" name="diseno-reel" className="solo-lector" aria-label={f.nombre} checked={f.id === elegido} onChange={() => onElegir(f.id)} />
              <span className="diseno-reel-mini" aria-hidden="true">
                <Vista estilo={f.id} guion={guiones.get(f.id)} quieto />
              </span>
            </label>
          ))}
        </div>
      </div>
      <div className="disenos-reel-ficha" aria-live="polite">
        <p className="disenos-reel-nombre">
          {ficha.nombre} {combinan.includes(elegido) && <span>★ Combina con tu {nombre}</span>}
        </p>
        <p className="disenos-reel-desc">{ficha.descripcion}</p>
      </div>
      {children}
      </div>
    </div>
  );
}
