// Composiciones registradas: el mismo guion con cada estilo del catálogo.
import React from "react";
import { Composition } from "remotion";
import { ALTO, ANCHO, duracionTotal, FPS, type Estilo, type Guion } from "./guion";
import { cuadrosDePrueba, Sonda } from "./qa/Sonda";
import { Video } from "./Video";
import { DURACION_PROMO, PromoFidalia } from "./promo/PromoFidalia";
import scrum from "../guiones/scrum.json";

const conEstilo = (estilo: Estilo): Guion => ({ ...(scrum as Guion), estilo });

const COMPOSICIONES: { id: string; estilo: Estilo }[] = [
  { id: "ScrumPosterPlano", estilo: "poster_plano" },
  { id: "ScrumTipografiaCinetica", estilo: "tipografia_cinetica" },
];

export const Root: React.FC = () => (
  <>
    {/* RM1-e: la que usa el render del servidor. Recibe el guion ya validado por props; la duración sale de él. */}
    <Composition
      id="Guion"
      component={Video}
      fps={FPS}
      width={ANCHO}
      height={ALTO}
      durationInFrames={duracionTotal(scrum as Guion)}
      defaultProps={{ guion: scrum as Guion }}
      calculateMetadata={({ props }) => ({ durationInFrames: duracionTotal(props.guion) })}
    />
    {/* QA de estilos (npm run qa): una escena por panel, congelada antes del corte. No la usa el producto. */}
    <Composition
      id="QA"
      component={Sonda}
      fps={FPS}
      width={ANCHO}
      height={ALTO}
      durationInFrames={duracionTotal(scrum as Guion)}
      defaultProps={{ guion: scrum as Guion }}
      calculateMetadata={({ props }) => ({ durationInFrames: duracionTotal(props.guion), width: ANCHO * cuadrosDePrueba(props.guion).length })}
    />
    {/* Video promocional de la plataforma con Kira (no lo usa el producto). */}
    <Composition id="PromoFidalia" component={PromoFidalia} fps={FPS} width={ANCHO} height={ALTO} durationInFrames={DURACION_PROMO} />
    {COMPOSICIONES.map(({ id, estilo }) => (
      <Composition
        key={id}
        id={id}
        component={Video}
        fps={FPS}
        width={ANCHO}
        height={ALTO}
        durationInFrames={duracionTotal(conEstilo(estilo))}
        defaultProps={{ guion: conEstilo(estilo) }}
        calculateMetadata={({ props }) => ({ durationInFrames: duracionTotal(props.guion) })}
      />
    ))}
  </>
);
