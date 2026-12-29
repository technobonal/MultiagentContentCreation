// Arma el video a partir del guion: una escena por entrada, encadenadas con transiciones.
// S3: con música, las duraciones salen del plan sincronizado (cada escena llega en un compás), la pista suena desde
// su primer compás y un golpe suave marca cada corte. El reproductor y el MP4 usan este mismo componente.
import React, { useMemo } from "react";
import { Audio, interpolate, Sequence, staticFile } from "remotion";
import { springTiming, TransitionSeries, type TransitionPresentation } from "@remotion/transitions";
import { slide } from "@remotion/transitions/slide";
import { wipe } from "@remotion/transitions/wipe";
import { CUADROS_TRANSICION, FPS, type Guion } from "./guion";
import { EscenaPosterPlano } from "./estilos/PosterPlano";
import { EscenaTipografiaCinetica } from "./estilos/TipografiaCinetica";
import { EscenaEfectosTexto } from "./estilos/EfectosTexto";
import { EscenaShonen } from "./estilos/Shonen";
import { EscenaAcido } from "./estilos/Acido";
import { EscenaSubtitulos } from "./estilos/Subtitulos";
import { EscenaCristal } from "./estilos/Cristal";
import { EscenaZine } from "./estilos/Zine";
import { EscenaCromo } from "./estilos/Cromo";
import { EscenaGarabato } from "./estilos/Garabato";
import { fade } from "@remotion/transitions/fade";
import { efectoPorId } from "./sonido/biblioteca";
import { ProveedorPulso } from "./sonido/pulso";
import { planDeVideo, type PlanVideo } from "./sonido/sincronia";
import { FirmaCierre } from "./comun/FirmaCierre";
import "./comun/fuentes";

// Cada estilo usa una transición con props distintas; se unifican en un solo tipo.
type Presentacion = TransitionPresentation<Record<string, unknown>>;

const ESTILOS: Record<Guion["estilo"], { Escena: typeof EscenaPosterPlano; transicion: () => Presentacion }> = {
  poster_plano: { Escena: EscenaPosterPlano, transicion: () => wipe({ direction: "from-bottom-left" }) as unknown as Presentacion },
  tipografia_cinetica: { Escena: EscenaTipografiaCinetica, transicion: () => slide({ direction: "from-bottom" }) as unknown as Presentacion },
  // E2: corte lateral rápido (el golpe lo dan los efectos del texto, no la transición).
  efectos_texto: { Escena: EscenaEfectosTexto, transicion: () => slide({ direction: "from-right" }) as unknown as Presentacion },
  // E3: el corte de viñeta de manga, un barrido diagonal seco.
  shonen: { Escena: EscenaShonen, transicion: () => wipe({ direction: "from-top-right" }) as unknown as Presentacion },
  // E4: corte lateral seco desde la izquierda (el glitch y las cintas ponen el resto).
  acido: { Escena: EscenaAcido, transicion: () => slide({ direction: "from-left" }) as unknown as Presentacion },
  // E5: fundido corto, como el corte de un creador (el ritmo lo dan los subtítulos).
  subtitulos: { Escena: EscenaSubtitulos, transicion: () => fade() as unknown as Presentacion },
  // E6: el líquido sube y cubre la escena (barrido desde abajo).
  cristal: { Escena: EscenaCristal, transicion: () => wipe({ direction: "from-bottom" }) as unknown as Presentacion },
  // E7: corte seco desde la izquierda, como un tijeretazo de collage.
  zine: { Escena: EscenaZine, transicion: () => wipe({ direction: "from-left" }) as unknown as Presentacion },
  // E8: deslizamiento vertical brillante, como cambiar de canal en un reproductor del 2000.
  cromo: { Escena: EscenaCromo, transicion: () => slide({ direction: "from-top" }) as unknown as Presentacion },
  // E9: pasar la hoja del cuaderno (deslizamiento lateral).
  garabato: { Escena: EscenaGarabato, transicion: () => slide({ direction: "from-right" }) as unknown as Presentacion },
};

const VOLUMEN_MUSICA = 0.8;
const CUADROS_FUNDIDO = 30; // la música se apaga suave en el último segundo

const Sonido: React.FC<{ plan: PlanVideo }> = ({ plan }) => {
  if (!plan.pista) return null;
  const corte = efectoPorId("golpe_suave");
  const cierre = efectoPorId("cierre");
  const ultima = plan.llegadas.length - 1;
  return (
    <>
      <Audio
        src={staticFile(plan.pista.archivo)}
        startFrom={plan.inicioMusica}
        volume={(f) =>
          VOLUMEN_MUSICA * interpolate(f, [plan.total - CUADROS_FUNDIDO, plan.total], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
        }
      />
      {plan.llegadas.slice(1).map((cuadro, i) => {
        const efecto = i + 1 === ultima ? cierre : corte;
        return efecto ? (
          <Sequence key={`sfx${i}`} from={cuadro} durationInFrames={Math.ceil(efecto.duracion * FPS) + 1} name={`efecto ${efecto.id}`}>
            <Audio src={staticFile(efecto.archivo)} volume={0.6} />
          </Sequence>
        ) : null;
      })}
    </>
  );
};

export const Video: React.FC<{ guion: Guion }> = ({ guion }) => {
  const { Escena, transicion } = ESTILOS[guion.estilo];
  const tiempo = springTiming({ config: { damping: 200 }, durationInFrames: CUADROS_TRANSICION });
  const plan = planDeVideo(guion);
  // TL3: cada escena lleva el tamaño de letra elegido; así lo usan los 10 estilos sin pasarlo de mano en mano.
  const { escenas, tamano_letra: talla } = guion;
  const conSuTalla = useMemo(() => (talla ? escenas.map((e) => ({ ...e, talla })) : escenas), [escenas, talla]);
  return (
    <>
      <TransitionSeries>
        {conSuTalla.flatMap((escena, i) => {
          const inicio = plan.inicios[i] ?? 0;
          const cuadros = plan.cuadros[i] ?? 1;
          const golpes = plan.golpes.map((g) => g - inicio).filter((g) => g >= 0 && g < cuadros);
          const bloque = (
            <TransitionSeries.Sequence key={`e${i}`} name={`${escena.tipo} ${i + 1}`} durationInFrames={cuadros}>
              <ProveedorPulso golpes={golpes}>
                <Escena escena={escena} guion={guion} />
                {escena.tipo === "cierre" ? <FirmaCierre guion={guion} /> : null}
              </ProveedorPulso>
            </TransitionSeries.Sequence>
          );
          return i === 0 ? [bloque] : [<TransitionSeries.Transition key={`t${i}`} presentation={transicion()} timing={tiempo} />, bloque];
        })}
      </TransitionSeries>
      <Sonido plan={plan} />
    </>
  );
};
