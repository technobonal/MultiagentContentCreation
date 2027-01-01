/**
 * VistaDiseno.tsx — DR1 · Un diseño de Reel con los textos de la pieza: quieto (miniatura) o en movimiento (el elegido).
 * Se carga aparte (Remotion pesa). Solo se mueve uno a la vez: diez videos juntos traban la pantalla.
 */
import { Player, Thumbnail } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS, type Guion } from "@video/guion";
import { Video } from "@video/Video";
import { memo } from "react";

const CUADRO_PORTADA = 45; // el título ya entró y todavía no se va
const ENTERO = { width: "100%", height: "100%" };

const reducirMovimiento = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

function VistaDiseno({ guion, quieto = false }: { guion: Guion; quieto?: boolean }) {
  const comun = {
    component: Video, inputProps: { guion }, compositionWidth: ANCHO, compositionHeight: ALTO,
    durationInFrames: duracionTotal(guion), fps: FPS, style: ENTERO,
  };
  return quieto || reducirMovimiento()
    ? <Thumbnail {...comun} frameToDisplay={CUADRO_PORTADA} />
    : <Player {...comun} loop autoPlay acknowledgeRemotionLicense />;
}

export default memo(VistaDiseno);
