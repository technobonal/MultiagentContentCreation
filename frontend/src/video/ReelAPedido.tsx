/**
 * ReelAPedido.tsx — RV3i · «＋ Hacer un Reel con este póster / carrusel» (pedido de Frank: antes aparecía un Reel
 * ya hecho, en un estilo que nadie había elegido).
 *
 * Tres momentos, uno por pantalla: elegir (el mismo paso del formulario, sin nada marcado), verlo armarse escena por
 * escena y, al estrenarse, descargarlo, cambiar el estilo o editarlo con el Director.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { EstiloVideo, PedidoVideo } from "../generar/api.ts";
import { PasoVideo, type BorradorVideo } from "../generar/PasoVideo.tsx";
import type { Estado } from "../timeline/types.ts";
import { AvisosReel } from "./AvisosReel.tsx";
import { enCurso, textoBoton } from "./mp4.ts";
import { EscenarioVideo } from "./PanelVideo.tsx";
import type { EtapaReel } from "./reelAPedido.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { textoVence } from "./vencimiento.ts";

const ReelEnVivo = lazy(() => import("./ReelEnVivo.tsx"));

interface Props {
  estado: Estado; // con el pedido ya puesto (`conPedido`)
  video: EstudioVideo;
  poster: boolean;
  pedido: PedidoVideo | null;
  etapa: EtapaReel;
  irA: (etapa: EtapaReel) => void;
  onArmar: (pedido: PedidoVideo) => void;
}

export function ReelAPedido({ estado, video, poster, pedido, etapa, irA, onArmar }: Props) {
  const alEstrenar = useCallback((estrenado: boolean) => {
    if (estrenado) irA("estrenado");
  }, [irA]);
  // Elegir y armar empiezan arriba: el botón que trae hasta acá queda lejos (abajo de todo, o en la descarga).
  const conArriba = etapa === "elegir" || etapa === "armar";
  useEffect(() => {
    if (conArriba) document.querySelector(".reel-a-pedido")?.scrollIntoView({ block: "start" });
  }, [conArriba, etapa]);
  if (etapa === "elegir") return <ElegirReel poster={poster} inicial={pedido} onArmar={onArmar} />;

  const trabajando = video.director.fase === "trabajando";
  if (etapa === "estudio") {
    return (
      <>
        <button type="button" className="boton boton--secundaria boton--chico escenario-reel-volver" disabled={trabajando} onClick={() => irA("estrenado")}>
          ← Volver a mi Reel
        </button>
        <EscenarioVideo video={video} />
      </>
    );
  }

  const problema = video.guion ? video.problemas[0] : "todavía no hay textos.";
  if (!video.guion || problema !== undefined) {
    return (
      <div className="reel-a-pedido">
        <p role="alert" className="panel-aprobacion-errores">No se pudo armar el Reel: {problema}</p>
        <button type="button" className="boton boton--secundaria" onClick={() => irA("elegir")}>Elegir otro estilo</button>
      </div>
    );
  }
  return (
    <div className="reel-a-pedido">
      <Suspense fallback={<p className="panel-video-ayuda">Preparando tu Reel…</p>}>
        <ReelEnVivo estado={estado} guion={video.guion} estrenado={etapa === "estrenado"} onEstreno={alEstrenar} />
      </Suspense>
      {etapa === "estrenado" && (
        <>
          <div className="escenario-reel-acciones">
            <button type="button" className="boton boton--decision boton--grande" onClick={video.descargarMp4} disabled={enCurso(video.mp4)}>
              <span aria-hidden="true">⬇</span> {textoBoton(video.mp4)}
            </button>
            <button type="button" className="boton boton--secundaria" onClick={() => irA("elegir")}>
              Elegir otro estilo
            </button>
            <button type="button" className="boton boton--secundaria" onClick={() => irA("estudio")}>
              ✎ Editarlo con el Director
            </button>
          </div>
          {enCurso(video.mp4) && (
            <progress className="progreso-mp4" max={100} value={video.mp4.fase === "progreso" ? video.mp4.pct : undefined} aria-label="Avance del video" />
          )}
          {video.mp4.fase === "listo" && (
            <>
              <p className="panel-video-ayuda" role="status">
                {`Listo: tu video ya se descargó. ${textoVence(video.mp4.vence)}`.trim()}
              </p>
              <AvisosReel avisos={video.mp4.avisos} comoArreglarlo="Prueba con otro estilo o edítalo con el Director." />
            </>
          )}
          {video.mp4.fase === "error" && <p role="alert" className="panel-aprobacion-errores">{video.mp4.motivos[0]}</p>}
        </>
      )}
    </div>
  );
}

const SIN_ELEGIR: BorradorVideo = { estilo: null, pista: null };
const conEstilo = (b: BorradorVideo): b is BorradorVideo<EstiloVideo> => b.estilo !== null;

export function ElegirReel({ poster, inicial, onArmar }: {
  poster: boolean; inicial: PedidoVideo | null; onArmar: (pedido: PedidoVideo) => void;
}) {
  const [borrador, setBorrador] = useState<BorradorVideo>(inicial ?? SIN_ELEGIR);
  return (
    <section className="reel-a-pedido" aria-label="Elegir cómo será tu Reel">
      <PasoVideo<EstiloVideo | null>
        titulo="¿Cómo quieres tu Reel?"
        ayuda={`Toca un estilo. Tu Reel se arma con los textos ya verificados de ${poster ? "este póster" : "este carrusel"}.`}
        video={borrador}
        principal={false}
        todos
        onCambiar={setBorrador}
      />
      <button type="button" className="boton-play" disabled={!conEstilo(borrador)} onClick={() => conEstilo(borrador) && onArmar(borrador)}>
        <span aria-hidden="true">▶</span> {conEstilo(borrador) ? "Armar mi Reel" : "Elige un estilo para empezar"}
      </button>
    </section>
  );
}
