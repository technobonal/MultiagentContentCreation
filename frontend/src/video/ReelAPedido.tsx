/**
 * ReelAPedido.tsx — RV3i · «＋ Hacer un Reel con este póster / carrusel» (pedido de Frank: antes aparecía un Reel
 * ya hecho, en un estilo que nadie había elegido).
 *
 * Tres momentos, uno por pantalla: elegir (el mismo paso del formulario, sin nada marcado), verlo armarse escena por
 * escena y, al estrenarse, descargarlo, cambiar el estilo o editarlo con el Director.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import type { EstiloVideo } from "../generar/api.ts";
import { PasoVideo, type BorradorVideo } from "../generar/PasoVideo.tsx";
import type { Estado } from "../timeline/types.ts";
import { AvisosReel } from "./AvisosReel.tsx";
import { enCurso, textoBoton } from "./mp4.ts";
import { EscenarioVideo } from "./PanelVideo.tsx";
import { estilosQueCombinan, fotosDeLaPieza, type EtapaReel, type PedidoReel } from "./reelAPedido.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { textoVence } from "./vencimiento.ts";

const ReelEnVivo = lazy(() => import("./ReelEnVivo.tsx"));

interface Props {
  estado: Estado; // con el pedido ya puesto (`conPedido`)
  video: EstudioVideo;
  poster: boolean;
  pedido: PedidoReel | null;
  etapa: EtapaReel;
  irA: (etapa: EtapaReel) => void;
  onArmar: (pedido: PedidoReel) => void;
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
  if (etapa === "elegir") return <ElegirReel estado={estado} poster={poster} inicial={pedido} onArmar={onArmar} />;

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

type Borrador = BorradorVideo & { sinFotos?: boolean };
const SIN_ELEGIR: Borrador = { estilo: null, pista: null };
const conEstilo = (b: Borrador): b is Borrador & { estilo: EstiloVideo } => b.estilo !== null;

export function ElegirReel({ estado, poster, inicial, onArmar }: {
  estado: Estado; poster: boolean; inicial: PedidoReel | null; onArmar: (pedido: PedidoReel) => void;
}) {
  const [borrador, setBorrador] = useState<Borrador>(inicial ?? SIN_ELEGIR);
  const nombre = poster ? "póster" : "carrusel";
  return (
    <section className="reel-a-pedido" aria-label="Elegir cómo será tu Reel">
      <PasoVideo<EstiloVideo | null>
        titulo="¿Cómo quieres tu Reel?"
        ayuda={`Toca un estilo y listo: lo demás ya viene como tu ${nombre}, y lo puedes cambiar. Los textos son los ya verificados.`}
        video={borrador}
        principal={false}
        todos
        onCambiar={(v) => setBorrador((b) => ({ ...b, ...v }))}
        pieza={{
          nombre,
          efecto: estado.plantilla?.efecto,
          combinan: estilosQueCombinan(estado.plantilla?.plantilla_id),
          fotos: (
            <FotosDeLaPieza
              nombre={nombre}
              fotos={fotosDeLaPieza(estado)}
              sinFotos={borrador.sinFotos ?? false}
              onElegir={(sinFotos) => setBorrador((b) => ({ ...b, sinFotos }))}
            />
          ),
        }}
      />
      <button type="button" className="boton-play" disabled={!conEstilo(borrador)} onClick={() => conEstilo(borrador) && onArmar(borrador)}>
        <span aria-hidden="true">▶</span> {conEstilo(borrador) ? "Armar mi Reel" : "Elige un estilo para empezar"}
      </button>
    </section>
  );
}

/** RV3j · Las mismas tarjetas del formulario; la primera muestra la foto de verdad. */
function FotosDeLaPieza({ nombre, fotos, sinFotos, onElegir }: {
  nombre: "póster" | "carrusel"; fotos: readonly { ref: string; src: string }[]; sinFotos: boolean; onElegir: (sinFotos: boolean) => void;
}) {
  const hay = fotos.length > 0;
  const elegidaSin = sinFotos || !hay;
  const tarjeta = (activa: boolean, apagada = false) => ["pieza", activa ? "pieza-elegida" : "", apagada ? "origen-apagado" : ""].join(" ");
  return (
    <>
      <p className="paso-titulo">Fotos</p>
      <div className="origen-fotos origen-fotos--dos" role="radiogroup" aria-label="Fotos del Reel">
        <label className={tarjeta(!elegidaSin, !hay)}>
          <input type="radio" name="fotos-reel" checked={!elegidaSin} disabled={!hay} onChange={() => onElegir(false)} />
          <span className="pieza-icono" aria-hidden="true">
            {hay ? <img className="foto-de-la-pieza" src={fotos[0]!.src} alt="" /> : <span className="pieza-simbolo">🖼</span>}
          </span>
          <span className="pieza-nombre">{fotos.length > 1 ? `Las del ${nombre}` : `La del ${nombre}`}</span>
          <span className="pieza-desc">{!hay ? `Tu ${nombre} no tiene fotos` : fotos.length > 1 ? `${fotos.length} fotos` : "La misma foto, en movimiento"}</span>
        </label>
        <label className={tarjeta(elegidaSin)}>
          <input type="radio" name="fotos-reel" checked={elegidaSin} onChange={() => onElegir(true)} />
          <span className="pieza-icono" aria-hidden="true"><span className="pieza-simbolo">Aa</span></span>
          <span className="pieza-nombre">Sin fotos</span>
          <span className="pieza-desc">Solo texto y diseño</span>
        </label>
      </div>
    </>
  );
}
