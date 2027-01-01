/**
 * VistaDiseno.tsx — DR1 · Un diseño de Reel con los textos de la pieza: quieto (miniatura) o con su ▶ (el elegido).
 * Se carga aparte (Remotion pesa).
 */
import { Thumbnail } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS, type Guion } from "@video/guion";
import { Video } from "@video/Video";
import { memo } from "react";
import { CUADRO_PORTADA, ReproductorReel } from "./ReproductorReel.tsx";

function VistaDiseno({ guion, quieto = false }: { guion: Guion; quieto?: boolean }) {
  if (!quieto) return <ReproductorReel guion={guion} controles={false} />;
  return (
    <Thumbnail
      component={Video} inputProps={{ guion }} compositionWidth={ANCHO} compositionHeight={ALTO}
      durationInFrames={duracionTotal(guion)} fps={FPS} frameToDisplay={CUADRO_PORTADA} style={{ width: "100%", height: "100%" }}
    />
  );
}

export default memo(VistaDiseno);
