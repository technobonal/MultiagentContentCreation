/**
 * PasoVideo.tsx — PO1-c5 · El Reel se pide en el formulario, junto con la pieza.
 *
 * Design thinking: la persona decide ANTES qué quiere recibir; no tiene que descubrir la pestaña «Video para Reels»
 * después de aprobar. Dos decisiones, nada más:
 *   · Estilo: dos tarjetas grandes (radios nativos: teclado, foco visible y lector de pantalla gratis).
 *   · Música: «La elige el Director» (recomendado, lo normal) o «La elijo yo», que abre el mismo selector de la
 *     galería de video (ánimos, ▶ muestra de 10 s).
 * El video se arma solo cuando una persona aprueba la pieza, con sus textos ya verificados.
 */
import { lazy, Suspense } from "react";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import { PISTAS, pistaPorId } from "@video/sonido/biblioteca";
import type { EstiloVideo, PedidoVideo } from "./api.ts";

// El selector de música (con su reproductor de muestras) se carga recién cuando la persona quiere elegir.
const SelectorMusica = lazy(() => import("../video/SelectorMusica.tsx"));

interface Props {
  numero: number;
  video: PedidoVideo;
  principal: boolean; // «Reel» solo: el MP4 es la entrega principal
  onCambiar: (video: PedidoVideo) => void;
}

export function PasoVideo({ numero, video, principal, onCambiar }: Props) {
  const elijoYo = video.pista !== null;
  return (
    <fieldset className="paso paso-video">
      <span className="paso-numero" aria-hidden="true">{numero}</span>
      <div className="paso-cuerpo">
        <legend className="paso-titulo">Video para Reels</legend>
        <p className="paso-ayuda">
          {principal
            ? "Se arma con los textos verificados de la fuente: primero los agentes los escriben y los revisan, y al aprobar sale tu Reel."
            : "Cuando apruebes la pieza, el Director arma el Reel solo, con sus textos ya verificados."}
        </p>

        <div className="estilos-reel" role="radiogroup" aria-label="Estilo del video">
          {CATALOGO_ESTILOS.map((e) => (
            <label key={e.id} className={video.estilo === e.id ? "estilo-reel estilo-reel-elegido" : "estilo-reel"}>
              <input
                type="radio"
                name="estilo-reel"
                checked={video.estilo === e.id}
                onChange={() => onCambiar({ ...video, estilo: e.id as EstiloVideo })}
              />
              <span className={`estilo-reel-muestra estilo-reel-muestra--${e.id}`} aria-hidden="true" />
              <span className="estilo-reel-nombre">{e.nombre}</span>
              <span className="estilo-reel-desc">{e.descripcion}</span>
            </label>
          ))}
        </div>

        <div className="segmentos musica-reel" role="radiogroup" aria-label="Música del video">
          <label className={!elijoYo ? "segmento segmento-activo" : "segmento"}>
            <input type="radio" name="musica-reel" checked={!elijoYo} onChange={() => onCambiar({ ...video, pista: null })} />
            La elige el Director <span className="paso-opcional">(recomendado)</span>
          </label>
          <label className={elijoYo ? "segmento segmento-activo" : "segmento"}>
            <input
              type="radio"
              name="musica-reel"
              checked={elijoYo}
              onChange={() => onCambiar({ ...video, pista: video.pista ?? PISTAS[0]?.id ?? null })}
            />
            La elijo yo
          </label>
        </div>
        {elijoYo && (
          <Suspense fallback={<p className="paso-ayuda">Cargando la música…</p>}>
            <SelectorMusica
              pista={pistaPorId(video.pista ?? undefined) ?? null}
              sugerida=""
              // «Sin música» en el selector vuelve a «La elige el Director»: el contrato no pide un Reel mudo.
              elegir={(id) => onCambiar({ ...video, pista: id })}
              alEscuchar={() => undefined}
            />
          </Suspense>
        )}
      </div>
    </fieldset>
  );
}
