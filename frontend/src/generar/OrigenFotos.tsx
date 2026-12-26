/**
 * OrigenFotos.tsx · «¿De dónde salen las fotos?»: UNA pregunta en UN lugar (pedido de Frank, 2026-12-25). Antes el
 * permiso de las fotos del PDF estaba arriba, junto a la fuente, y las fotos propias se cargaban más abajo.
 *
 * Tres tarjetas (radios nativos): del PDF, mis fotos o sin fotos. Elegir «Del PDF» es dar el permiso, y la licencia
 * queda editable debajo. Con un PDF nuevo ninguna viene marcada: esa decisión es de la persona.
 */
import type { ReactNode } from "react";
import { esPdf } from "./api.ts";
import type { OrigenFotos as Origen, Pedido } from "./api.ts";

interface Props {
  fuente: Pedido["fuente"];
  origen: Origen | null;
  licencia: string;
  singular?: boolean; // el póster lleva una sola foto
  onElegir: (o: Origen) => void;
  onLicencia: (texto: string) => void;
  /** La tira y la biblioteca: se muestran con «Del PDF» (para cambiar alguna; no en el póster, que lleva una sola) y con «Mis fotos». */
  children: ReactNode;
}

type Opcion = { id: Origen; icono: string; nombre: string; desc: string };

const OPCIONES: Opcion[] = [
  { id: "pdf", icono: "📄", nombre: "Del PDF", desc: "Las elegimos por ti" },
  { id: "mias", icono: "📷", nombre: "Mis fotos", desc: "Tú las subes y las ubicas" },
  { id: "ninguna", icono: "Aa", nombre: "Sin fotos", desc: "Solo texto y diseño" },
];

const OPCIONES_UNA: Opcion[] = [
  { id: "pdf", icono: "📄", nombre: "Del PDF", desc: "La elegimos por ti" },
  { id: "mias", icono: "📷", nombre: "Mi foto", desc: "Tú la subes" },
  { id: "ninguna", icono: "Aa", nombre: "Sin foto", desc: "Solo texto y diseño" },
];

export function OrigenFotos({ fuente, origen, licencia, singular = false, onElegir, onLicencia, children }: Props) {
  const hayPdf = esPdf(fuente);
  return (
    <>
      <div className="origen-fotos" role="radiogroup" aria-label="¿De dónde salen las fotos?" data-pendiente={origen === null || undefined}>
        {(singular ? OPCIONES_UNA : OPCIONES).map(({ id, icono, nombre, desc }) => {
          const apagada = id === "pdf" && !hayPdf;
          return (
            <label key={id} className={["pieza", origen === id ? "pieza-elegida" : "", apagada ? "origen-apagado" : ""].join(" ")}>
              <input type="radio" name="origen-fotos" checked={origen === id} disabled={apagada} onChange={() => onElegir(id)} />
              <span className="pieza-icono" aria-hidden="true"><span className="pieza-simbolo">{icono}</span></span>
              <span className="pieza-nombre">{nombre}</span>
              <span className="pieza-desc">{apagada ? "Tu documento no es un PDF" : desc}</span>
            </label>
          );
        })}
      </div>
      {origen === "pdf" && (
        <div className="origen-permiso">
          <p>Al elegir esta opción confirmas que tienes permiso para usar las fotos del PDF. {singular ? "Si prefieres una tuya, elige «Mi foto»." : "Si prefieres una tuya en algún lugar, tócalo y elige la foto."}</p>
          <label className="permiso-licencia">
            <span>Licencia de las fotos</span>
            <input value={licencia} onChange={(e) => onLicencia(e.currentTarget.value)} />
          </label>
        </div>
      )}
      {((origen === "pdf" && !singular) || origen === "mias") && children}
    </>
  );
}
