// Composiciones registradas: el mismo guion con cada estilo del catálogo.
import React from "react";
import { Composition } from "remotion";
import { ALTO, ANCHO, duracionTotal, FPS, type Estilo, type Guion } from "./guion";
import { Video } from "./Video";
import scrum from "../guiones/scrum.json";

const conEstilo = (estilo: Estilo): Guion => ({ ...(scrum as Guion), estilo });

const COMPOSICIONES: { id: string; estilo: Estilo }[] = [
  { id: "ScrumPosterPlano", estilo: "poster_plano" },
  { id: "ScrumTipografiaCinetica", estilo: "tipografia_cinetica" },
];

export const Root: React.FC = () => (
  <>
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
