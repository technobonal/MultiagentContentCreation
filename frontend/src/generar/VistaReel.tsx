/**
 * VistaReel.tsx — PO1-c5 (c5-7a) · Vista previa del Reel en el formulario: un marco 9:16 con un Reel de ejemplo
 * (4 escenas) en el estilo y con la música elegidos. Cambia al instante al tocar otro estilo o pista.
 *
 * Mismo panel que la vista previa de la plantilla (`VistaPrevia.tsx`): en celular arranca plegado. Se carga aparte
 * (Remotion pesa): solo lo baja quien eligió Reel. Arranca sin sonido (los navegadores bloquean el audio sin un toque)
 * y, con «reducir movimiento», quieto en la primera escena: el ▶ queda a mano.
 */
import { Player } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS } from "@video/guion";
import { Video } from "@video/Video";
import { useMemo, useState } from "react";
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
}

const SIN_FOTOS: readonly (string | null)[] = [];

const reducirMovimiento = () =>
  typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function VistaReel({ estilo, pista, idioma, atribucion, fotos = SIN_FOTOS, efecto, efectoEn }: Props) {
  const [abiertaMovil, setAbiertaMovil] = useState(false);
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
          Vista previa · Reel 9:16
        </span>
        <div className="vista-previa-marco vista-previa-reel" style={{ aspectRatio: `${ANCHO} / ${ALTO}` }}>
          <Player
            // Otro estilo = otra composición: se remonta para arrancar desde la primera escena.
            key={estilo}
            component={Video}
            inputProps={{ guion }}
            compositionWidth={ANCHO}
            compositionHeight={ALTO}
            durationInFrames={duracionTotal(guion)}
            fps={FPS}
            controls
            loop
            autoPlay={!reducirMovimiento()}
            initiallyMuted
            acknowledgeRemotionLicense
            style={{ width: "100%", height: "100%" }}
          />
        </div>
        <p className="vista-previa-pie">
          Reel · {guion.escenas.length} escenas · <em>texto de ejemplo</em>
        </p>
      </div>
    </div>
  );
}
