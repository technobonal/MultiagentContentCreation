/**
 * ReproductorReel.tsx — El reproductor de todos los Reels: quieto en la portada hasta que la persona toca ▶.
 *
 * Mientras no se tocó, se ve el cuadro donde el título ya entró (el cuadro 0 está vacío); al tocar, va desde el
 * principio y con sonido (el toque lo habilita). Al terminar vuelve a la portada con su ▶: no se repite solo. Para volver a la portada (otro diseño, otra canción) se monta de nuevo.
 */
import { Player, type PlayerRef } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS, type Guion } from "@video/guion";
import { Video } from "@video/Video";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { BotonPlay } from "./BotonPlay.tsx";

export const CUADRO_PORTADA = 45; // el título ya entró y todavía no se va

export function ReproductorReel({ guion, reproductor, controles = true }: {
  guion: Guion;
  reproductor?: Ref<PlayerRef | null>;
  controles?: boolean; // false = vista chica: tocar el video lo pausa o lo sigue
}) {
  const propio = useRef<PlayerRef>(null);
  useImperativeHandle<PlayerRef | null, PlayerRef | null>(reproductor, () => propio.current);
  const [empezo, setEmpezo] = useState(false);
  const duracion = duracionTotal(guion);
  const portada = Math.min(CUADRO_PORTADA, duracion - 1);
  useEffect(() => {
    const p = propio.current;
    if (!p) return;
    const alEmpezar = () => setEmpezo(true); // también si se toca una miniatura, que lleva a su escena
    const alTerminar = () => {
      p.seekTo(portada);
      setEmpezo(false);
    };
    p.addEventListener("play", alEmpezar);
    p.addEventListener("ended", alTerminar);
    return () => {
      p.removeEventListener("play", alEmpezar);
      p.removeEventListener("ended", alTerminar);
    };
  }, [portada]);
  return (
    <>
      <Player
        ref={propio}
        component={Video}
        inputProps={{ guion }}
        compositionWidth={ANCHO}
        compositionHeight={ALTO}
        durationInFrames={duracion}
        fps={FPS}
        initialFrame={portada}
        controls={controles && empezo}
        clickToPlay
        moveToBeginningWhenEnded={false} // el cuadro 0 está vacío: vuelve a la portada
        acknowledgeRemotionLicense
        style={{ width: "100%", height: "100%" }}
      />
      {!empezo && (
        <BotonPlay
          alTocar={(e) => {
            propio.current?.seekTo(0);
            propio.current?.play(e);
          }}
        />
      )}
    </>
  );
}
