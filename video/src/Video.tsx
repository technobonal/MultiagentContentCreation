// Arma el video a partir del guion: una escena por entrada, encadenadas con transiciones.
import React from "react";
import { springTiming, TransitionSeries, type TransitionPresentation } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { CUADROS_TRANSICION, cuadrosDeEscena, type Guion } from "./guion";
import { EscenaPosterPlano } from "./estilos/PosterPlano";
import { EscenaTipografiaCinetica } from "./estilos/TipografiaCinetica";
import "./comun/fuentes";

// Cada estilo usa una transición con props distintas; se unifican en un solo tipo.
type Presentacion = TransitionPresentation<Record<string, unknown>>;

const ESTILOS: Record<Guion["estilo"], { Escena: typeof EscenaPosterPlano; transicion: () => Presentacion }> = {
  poster_plano: { Escena: EscenaPosterPlano, transicion: () => wipe({ direction: "from-bottom-left" }) as unknown as Presentacion },
  tipografia_cinetica: { Escena: EscenaTipografiaCinetica, transicion: () => slide({ direction: "from-bottom" }) as unknown as Presentacion },
};

export const Video: React.FC<{ guion: Guion }> = ({ guion }) => {
  const { Escena, transicion } = ESTILOS[guion.estilo];
  const tiempo = springTiming({ config: { damping: 200 }, durationInFrames: CUADROS_TRANSICION });
  return (
    <TransitionSeries>
      {guion.escenas.flatMap((escena, i) => {
        const bloque = (
          <TransitionSeries.Sequence key={`e${i}`} name={`${escena.tipo} ${i + 1}`} durationInFrames={cuadrosDeEscena(escena)}>
            <Escena escena={escena} guion={guion} />
          </TransitionSeries.Sequence>
        );
        return i === 0 ? [bloque] : [<TransitionSeries.Transition key={`t${i}`} presentation={transicion()} timing={tiempo} />, bloque];
      })}
    </TransitionSeries>
  );
};
