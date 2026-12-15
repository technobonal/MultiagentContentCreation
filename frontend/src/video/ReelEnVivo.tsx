/**
 * ReelEnVivo.tsx — PO1-c5 (c5-6a) · Con «Reel» solo, la persona ve SOLO el Reel (pedido de Frank: «yo no quiero
 * que salga guion del Reel, solo el Reel»).
 *
 * Mientras los agentes escriben y verifican, la mesa de armado del video (la misma del Director) recibe cada escena
 * con su animación real y un globo dice qué hace el equipo. Cuando el equipo termina y pide la aprobación, entra el
 * reproductor con el Reel completo, en bucle, para mirarlo antes de aprobar. Por dentro sigue siendo el mismo flujo
 * verificado (los slides son el material de trabajo): acá no se ven.
 * Se carga aparte (Remotion pesa): solo lo baja quien pidió un Reel.
 */
import { Player } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS } from "@video/guion";
import { Video } from "@video/Video";
import type { Estado } from "../timeline/types.ts";
import { MesaArmado, TiraArmado } from "./MesaArmado.tsx";
import { accionReel, reelArmandose, reelParaAprobar } from "./reelEnVivo.ts";
import { problemasDe } from "./useEstudioVideo.ts";

export default function ReelEnVivo({ estado }: { estado: Estado }) {
  const reel = reelArmandose(estado);
  const completo = reelParaAprobar(estado) && reel.escenas.length > 0 && problemasDe(reel).length === 0;
  return (
    <div className="escenario-video reel-en-vivo">
      {completo ? (
        <>
          <div className="reproductor-video estreno">
            <Player
              component={Video}
              inputProps={{ guion: reel }}
              compositionWidth={ANCHO}
              compositionHeight={ALTO}
              durationInFrames={duracionTotal(reel)}
              fps={FPS}
              controls
              loop
              autoPlay
              acknowledgeRemotionLicense
              style={{ width: "100%", height: "100%" }}
            />
          </div>
          {/* Completo: sin el hueco que espera otra escena, y las escenas se iluminan una tras otra. */}
          <TiraArmado armando={reel} cerrando />
        </>
      ) : (
        <>
          <MesaArmado armando={reel} accion={accionReel(estado)} cerrando={false} />
          <TiraArmado armando={reel} cerrando={false} />
        </>
      )}
    </div>
  );
}
