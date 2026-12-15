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
import { lazy, Suspense, type ReactNode } from "react";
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
  /** c5-8e: en la columna derecha (Reel solo), con la vista previa arriba (`children`). */
  columna?: boolean;
  children?: ReactNode;
}

export function PasoVideo({ numero, video, principal, onCambiar, columna = false, children }: Props) {
  const elijoYo = video.pista !== null;
  return (
    <fieldset className={columna ? "paso paso-video paso-video--columna" : "paso paso-video"}>
      <span className="paso-numero" aria-hidden="true">{numero}</span>
      <div className="paso-cuerpo">
        <legend className="paso-titulo">{principal ? "Estilo y música" : "Video para Reels"}</legend>
        <p className="paso-ayuda">
          {principal
            ? "El Director del Reel lo escribe desde tu fuente en segundos, con cada dato verificado. Lo mirás, lo aprobás y se descarga."
            : "Cuando apruebes la pieza, el Director arma el Reel solo, con sus textos ya verificados."}
        </p>
        {children}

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
