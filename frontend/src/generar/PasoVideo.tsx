/**
 * PasoVideo.tsx — PO1-c5 · El Reel se pide en el formulario, junto con la pieza.
 *
 * Design thinking: la persona decide ANTES qué quiere recibir; no tiene que descubrir la pestaña «Video para Reels»
 * después de aprobar. Dos decisiones, nada más:
 *   · Estilo: tarjetas destacadas (radios nativos: teclado, foco visible y lector de pantalla gratis) y, con más
 *     estilos, la galería con filtros por tono (E1, `GaleriaEstilos`).
 *   · Música: «La elige el Director» (recomendado, lo normal) o «La elijo yo», que abre el mismo selector de la
 *     galería de video (ánimos, ▶ muestra de 10 s).
 *   · R2 · Letras con efecto (plegable, opcional): las mismas tarjetas del carrusel. Con la pieza, «Como la pieza»
 *     (lo normal: el Reel repite su letra); con Reel solo, «Sin efecto» de entrada. Solo en los estilos que ya lo
 *     dibujan (`ESTILOS_CON_EFECTO`).
 * El video se arma solo cuando una persona aprueba la pieza, con sus textos ya verificados.
 */
import { lazy, Suspense, type ReactNode } from "react";
import { ESTILOS_CON_EFECTO, type LugarEfecto } from "@video/guion";
import { PISTAS, pistaPorId } from "@video/sonido/biblioteca";
import type { EstiloVideo, PedidoVideo } from "./api.ts";
import { GaleriaEstilos } from "./GaleriaEstilos.tsx";
import { EFECTOS, LetrasConEfecto } from "./SlidesEspeciales.tsx";

/** R2 · Dónde va el efecto, como las casillas de Slides especiales. */
const LUGARES: readonly { id: LugarEfecto; nombre: string; icono: string }[] = [
  { id: "titulo", nombre: "Título", icono: "T" },
  { id: "cifra", nombre: "Cifra gigante", icono: "15" },
  { id: "cierre", nombre: "Palabras gigantes", icono: "Aa" },
];
const TODOS = LUGARES.map((l) => l.id);

/** Casillas de dónde va el efecto: libres, sin condiciones (pedido de Frank). Ninguna tildada = sin efecto. */
function LugaresEfecto({ elegidos, onCambiar }: { elegidos: readonly LugarEfecto[]; onCambiar: (l: LugarEfecto[]) => void }) {
  return (
    <div className="submenu-fila">
      <p className="submenu-ayuda">Dónde va el efecto:</p>
      <div className="segmentos" role="group" aria-label="Dónde va el efecto">
        {LUGARES.map((l) => {
          const activo = elegidos.includes(l.id);
          return (
            <label key={l.id} className={activo ? "segmento segmento-activo" : "segmento"}>
              <input
                type="checkbox"
                checked={activo}
                onChange={() => onCambiar(TODOS.filter((id) => (id === l.id ? !activo : elegidos.includes(id))))}
              />
              <span className="submenu-opcion">
                <span className="casilla" aria-hidden="true">{activo ? "✓" : ""}</span>
                <span className="molde-icono" aria-hidden="true">{l.icono}</span>
                {l.nombre}
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}

/** Lugares y letra se acomodan entre sí: ninguna casilla = «Sin efecto»; tildar una sin efecto elige uno (Peluche en
 * el Reel solo; con pieza, el de la pieza); elegir un efecto sin casillas las tilda todas. Las tres = sin valor. */
export function conLugares(video: PedidoVideo, lugares: LugarEfecto[], principal: boolean): PedidoVideo {
  if (lugares.length === 0) return { ...video, efecto: "ninguno", efectoEn: undefined };
  const sinEfecto = (video.efecto ?? (principal ? "ninguno" : "auto")) === "ninguno";
  const efecto = sinEfecto ? (principal ? "peluche" : undefined) : video.efecto;
  return { ...video, efecto, efectoEn: lugares.length === TODOS.length ? undefined : lugares };
}

/** Opciones de letra del Reel: sin pieza no hay «Como la pieza». */
const efectosReel = (principal: boolean) =>
  principal
    ? EFECTOS.filter((e) => e.id !== "auto")
    : EFECTOS.map((e) => (e.id === "auto" ? { ...e, nombre: "Como la pieza" } : e));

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

        <GaleriaEstilos elegido={video.estilo} onElegir={(id) => onCambiar({ ...video, estilo: id as EstiloVideo })} />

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

        {ESTILOS_CON_EFECTO.includes(video.estilo) && (
          <LetrasConEfecto
            nombre="efecto-reel"
            efecto={video.efecto ?? (principal ? "ninguno" : "auto")}
            opciones={efectosReel(principal)}
            ayuda="El efecto va en el título grande del Reel. Los textos chicos quedan normales para que se lean bien."
            onCambiar={({ efecto }) => onCambiar({ ...video, efecto: efecto === "auto" ? undefined : efecto, ...(efecto === "ninguno" ? { efectoEn: undefined } : {}) })}
          >
            <LugaresEfecto
              elegidos={(video.efecto ?? (principal ? "ninguno" : "auto")) === "ninguno" ? [] : (video.efectoEn ?? TODOS)}
              onCambiar={(lugares) => onCambiar(conLugares(video, lugares, principal))}
            />
          </LetrasConEfecto>
        )}
      </div>
    </fieldset>
  );
}
