/**
 * VistaReel.tsx — PO1-c5 (c5-7a) · Vista previa del Reel en el formulario: un marco 9:16 con un Reel de ejemplo
 * (4 escenas) en el estilo y con la música elegidos. Cambia al instante al tocar otro estilo o pista.
 *
 * Mismo panel que la vista previa de la plantilla (`VistaPrevia.tsx`): en celular se puede plegar. Se carga aparte
 * (Remotion pesa): solo lo baja quien eligió Reel. Queda quieto en la portada hasta que la
 * persona toca ▶.
 */
import { ALTO, ANCHO } from "@video/guion";
import { useMemo, useState } from "react";
import { ReproductorReel } from "../video/ReproductorReel.tsx";
import type { EstiloVideo, Idioma, PedidoVideo } from "./api.ts";
import { reelDeEjemplo } from "./reelDeEjemplo.ts";

interface Props {
  estilo: EstiloVideo;
  pista: string | null;
  idioma: Idioma;
  atribucion: string;
  fotos?: readonly (string | null)[]; // c5-8f: tus fotos (portada, escena 2 y 3) también en la muestra
  efecto?: PedidoVideo["efecto"]; // R2: la letra del título
  efectoEn?: PedidoVideo["efectoEn"]; // R2: dónde va
  tipo?: string | undefined; // qué se publica («Promoción»)
}

const SIN_FOTOS: readonly (string | null)[] = [];

export default function VistaReel({ estilo, pista, idioma, atribucion, fotos = SIN_FOTOS, efecto, efectoEn, tipo }: Props) {
  const [abiertaMovil, setAbiertaMovil] = useState(true); // UF5: a la vista también en el celular; se puede plegar
  const guion = useMemo(
    () => reelDeEjemplo(estilo, idioma, pista, atribucion, fotos, efecto, efectoEn),
    [estilo, idioma, pista, atribucion, fotos, efecto, efectoEn],
  );
  return (
    <div className={abiertaMovil ? "vista-previa vista-previa-abierta" : "vista-previa"}>
      <button
        type="button"
        className="boton boton--sutil boton--chico vista-previa-alternar"
        aria-expanded={abiertaMovil}
        onClick={() => setAbiertaMovil((v) => !v)}
      >
        Vista previa
        <span aria-hidden="true" className={abiertaMovil ? "flecha-retraer flecha-abierta" : "flecha-retraer"}>
          ▾
        </span>
      </button>
      <div className="vista-previa-cuerpo">
        <span className="vista-previa-titulo" aria-hidden="true">
          {tipo ? `Vista previa · ${tipo}` : "Vista previa · Reel 9:16"}
        </span>
        <div className="vista-previa-marco vista-previa-reel" style={{ aspectRatio: `${ANCHO} / ${ALTO}` }}>
          {/* Otro estilo = otra composición: se monta de nuevo, quieto en su portada. */}
          <ReproductorReel key={estilo} guion={guion} />
        </div>
        <p className="vista-previa-pie">
          Reel · {guion.escenas.length} escenas · <em>texto de ejemplo</em>
        </p>
      </div>
    </div>
  );
}
