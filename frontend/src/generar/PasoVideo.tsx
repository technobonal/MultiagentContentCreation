/**
 * PasoVideo.tsx — PO1-c5 · «Reel» solo: su estilo, su música y sus letras, en el formulario.
 *
 * UF4: con una pieza (Carrusel + Reel, Póster + Reel) el Reel se elige una sola vez, al aprobarla (`ElegirReel`).
 * A la vista queda el estilo; la música y las letras van en «Personalizar».
 *   · Estilo: tarjetas destacadas (radios nativos: teclado, foco visible y lector de pantalla gratis) y, con más
 *     estilos, la galería con filtros por tono (E1, `GaleriaEstilos`).
 *   · Música: «La elige el Director» (recomendado, lo normal) o «La elijo yo», que abre el mismo selector de la
 *     galería de video (ánimos, ▶ muestra de 10 s).
 *   · R2 · Letras con efecto (plegable, opcional): las mismas tarjetas del carrusel. Con la pieza, «Como la pieza»
 *     (lo normal: el Reel repite su letra); con Reel solo, «Sin efecto» de entrada. Los 10 estilos lo dibujan
 *     (`ESTILOS_CON_EFECTO`).
 * El video se arma solo cuando una persona aprueba la pieza, con sus textos ya verificados.
 */
import { lazy, Suspense, type ReactNode } from "react";
import { ESTILOS_CON_EFECTO, type LugarEfecto } from "@video/guion";
import { PISTAS, pistaPorId } from "@video/sonido/biblioteca";
import type { EfectoTexto } from "../timeline/types.ts";
import type { EstiloVideo, PedidoVideo } from "./api.ts";
import { GaleriaEstilos } from "./GaleriaEstilos.tsx";
import type { Publicacion } from "./publicacion.ts";
import { Personalizar } from "./Personalizar.tsx";
import { EFECTOS, LetrasConEfecto, efectoEnPalabras } from "./SlidesEspeciales.tsx";

/** R2 · Las partes del Reel que pueden llevar el efecto, como mini pantallas con su texto de muestra. */
const LUGARES: readonly { id: LugarEfecto; nombre: string; desc: string; muestra: string }[] = [
  { id: "titulo", nombre: "Portada", desc: "y frases", muestra: "Aa" },
  { id: "cifra", nombre: "Cifra gigante", desc: "el número", muestra: "15" },
  { id: "cierre", nombre: "Cierre", desc: "marca final", muestra: "Fidalia" },
];
const TODOS = LUGARES.map((l) => l.id);

/**
 * Design thinking (pedido de Frank: «que al usuario le resulte fácil»): en vez de casillas abstractas, tres mini
 * pantallas del Reel que MUESTRAN la letra elegida en cada parte. Se toca la pantalla para prenderla o apagarla
 * (✓ / +); la apagada queda con letra normal. Libres: ninguna prendida = sin efecto (lo acomoda `conLugares`).
 */
function LugaresEfecto({ elegidos, efecto, onCambiar }: {
  elegidos: readonly LugarEfecto[]; efecto: string | undefined; onCambiar: (l: LugarEfecto[]) => void;
}) {
  return (
    <div className="submenu-fila">
      <p className="submenu-ayuda">
        <strong>¿En qué partes del Reel?</strong> Toca una pantalla para ponerle o quitarle el efecto.
      </p>
      <div className="lugares-reel" role="group" aria-label="En qué partes del Reel va el efecto">
        {LUGARES.map((l) => {
          const activo = elegidos.includes(l.id);
          const conMuestra = activo && efecto !== undefined;
          return (
            <label key={l.id} className={activo ? "lugar-reel lugar-reel--activo" : "lugar-reel"}>
              <input
                type="checkbox"
                className="solo-lector"
                checked={activo}
                onChange={() => onCambiar(TODOS.filter((id) => (id === l.id ? !activo : elegidos.includes(id))))}
              />
              <span className="lugar-reel-pantalla" aria-hidden="true">
                <span
                  className={conMuestra ? `muestra-efecto muestra-efecto--${efecto} lugar-reel-texto` : "muestra-efecto lugar-reel-texto"}
                  data-texto={l.muestra}
                >
                  {l.muestra}
                </span>
                <span className="lugar-reel-marca">{activo ? "✓" : "+"}</span>
              </span>
              <span className="lugar-reel-nombre">{l.nombre}</span>
              <span className="lugar-reel-desc">{l.desc}</span>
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

/** «Como el póster (Neón)»: dice qué letra es, sin tener que ir a mirar la pieza. */
const efectosDeLaPieza = ({ nombre, efecto }: LetraDeLaPieza) => {
  const letra = EFECTOS.find((e) => e.id === efecto)?.nombre ?? "sin efecto";
  return EFECTOS.map((e) => (e.id === "auto" ? { ...e, nombre: `Como el ${nombre} (${letra})` } : e));
};

// El selector de música (con su reproductor de muestras) se carga recién cuando la persona quiere elegir.
const SelectorMusica = lazy(() => import("../video/SelectorMusica.tsx"));

interface Props {
  numero: number;
  video: PedidoVideo;
  onCambiar: (video: PedidoVideo) => void;
  publicacion?: Publicacion | undefined; // R3: recomienda los estilos que le van
  /** c5-8e: la vista previa, arriba de los estilos. */
  children?: ReactNode;
}

/** La pieza de la que sale el Reel y la letra que ya tiene. */
export interface LetraDeLaPieza {
  nombre: "póster" | "carrusel";
  efecto: EfectoTexto | undefined;
}

/** Qué efecto lleva la letra del Reel y en qué partes: en el formulario y, con el Reel ya armado, al lado del video. */
export function LetrasDelReel({ video, principal, pieza, titulo, ayuda, onCambiar }: {
  video: PedidoVideo; principal: boolean; pieza?: LetraDeLaPieza | undefined; titulo?: string; ayuda?: string;
  onCambiar: (video: PedidoVideo) => void;
}) {
  if (!ESTILOS_CON_EFECTO.includes(video.estilo)) return null;
  // Sin letra que repetir (Reel solo, o una pieza sin efecto): los lugares arrancan apagados.
  const sinLetraPropia = principal || (pieza !== undefined && !pieza.efecto);
  return (
    <LetrasConEfecto
      nombre="efecto-reel"
      titulo={titulo}
      efecto={video.efecto ?? (principal ? "ninguno" : "auto")}
      opciones={pieza && !principal ? efectosDeLaPieza(pieza) : efectosReel(principal)}
      ayuda={ayuda ?? "El efecto va en el título grande del Reel. Los textos chicos quedan normales para que se lean bien."}
      onCambiar={({ efecto }) => onCambiar({ ...video, efecto: efecto === "auto" ? undefined : efecto, ...(efecto === "ninguno" ? { efectoEn: undefined } : {}) })}
    >
      <LugaresEfecto
        elegidos={(video.efecto ?? (sinLetraPropia ? "ninguno" : "auto")) === "ninguno" ? [] : (video.efectoEn ?? TODOS)}
        // «Como la pieza» todavía no se sabe cuál es: la muestra va con Peluche, el favorito de la casa.
        efecto={video.efecto && video.efecto !== "ninguno" ? video.efecto : sinLetraPropia ? undefined : (pieza?.efecto ?? "peluche")}
        onCambiar={(lugares) => onCambiar(conLugares(video, lugares, sinLetraPropia))}
      />
    </LetrasConEfecto>
  );
}

export function PasoVideo({ numero, video, onCambiar, publicacion, children }: Props) {
  const elijoYo = video.pista !== null;
  const pista = pistaPorId(video.pista ?? undefined);
  const musica = (
    <>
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
    </>
  );
  return (
    <fieldset className="paso paso-video paso-video--columna">
      <span className="paso-numero" aria-hidden="true">{numero}</span>
      <div className="paso-cuerpo">
        <legend className="paso-titulo">Estilo del Reel</legend>
        <p className="paso-ayuda">
          El Director del Reel lo escribe desde tu documento en segundos, con cada dato verificado.
        </p>
        {children}

        <GaleriaEstilos elegido={video.estilo ?? ""} publicacion={publicacion} onElegir={(id) => onCambiar({ ...video, estilo: id as EstiloVideo })} />

        <Personalizar incluye="Música y letras con efecto" resumen={`${pista ? `música «${pista.titulo}»` : "música del Director"} · ${efectoEnPalabras(video.efecto ?? "ninguno")}`}>
          <div className="personalizar-musica">
            <p className="mas-opciones-rotulo">Música</p>
            {musica}
          </div>
          <LetrasDelReel video={video} principal onCambiar={onCambiar} />
        </Personalizar>
      </div>
    </fieldset>
  );
}
