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
import { EFECTOS, LetrasConEfecto } from "./SlidesEspeciales.tsx";

/** El pedido mientras se elige: el estilo puede faltar (RV3i: el Reel a pedido no trae ninguno marcado). */
export type BorradorVideo<E extends EstiloVideo | null = EstiloVideo | null> = Omit<PedidoVideo, "estilo"> & { estilo: E };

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
export function conLugares<E extends EstiloVideo | null>(video: BorradorVideo<E>, lugares: LugarEfecto[], principal: boolean): BorradorVideo<E> {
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

interface Props<E extends EstiloVideo | null> {
  numero?: number; // sin número, es una decisión suelta (el Reel a pedido)
  titulo?: string;
  ayuda?: string;
  todos?: boolean; // todos los estilos a la vista, sin «Más estilos»
  video: BorradorVideo<E>;
  principal: boolean; // «Reel» solo: el MP4 es la entrega principal
  onCambiar: (video: BorradorVideo<E | EstiloVideo>) => void;
  publicacion?: Publicacion | undefined; // R3: recomienda los estilos que le van
  /** c5-8e: en la columna derecha (Reel solo), con la vista previa arriba (`children`). */
  columna?: boolean;
  children?: ReactNode;
  /** RV3j: la pieza ya hecha de la que sale el Reel: su letra, los estilos que combinan y la elección de fotos. */
  pieza?: PiezaDelReel;
}

/** La pieza de la que sale el Reel y la letra que ya tiene. */
export interface LetraDeLaPieza {
  nombre: "póster" | "carrusel";
  efecto: EfectoTexto | undefined;
}

export interface PiezaDelReel extends LetraDeLaPieza {
  combinan: readonly string[];
  fotos: ReactNode;
}

/** Qué efecto lleva la letra del Reel y en qué partes: en el formulario y, con el Reel ya armado, al lado del video. */
export function LetrasDelReel<E extends EstiloVideo | null>({ video, principal, pieza, abierta, titulo, ayuda, onCambiar }: {
  video: BorradorVideo<E>; principal: boolean; pieza?: LetraDeLaPieza | undefined; abierta: boolean; titulo?: string; ayuda?: string;
  onCambiar: (video: BorradorVideo<E>) => void;
}) {
  if (video.estilo !== null && !ESTILOS_CON_EFECTO.includes(video.estilo)) return null;
  // Sin letra que repetir (Reel solo, o una pieza sin efecto): los lugares arrancan apagados.
  const sinLetraPropia = principal || (pieza !== undefined && !pieza.efecto);
  return (
    <LetrasConEfecto
      nombre="efecto-reel"
      titulo={titulo}
      efecto={video.efecto ?? (principal ? "ninguno" : "auto")}
      opciones={pieza && !principal ? efectosDeLaPieza(pieza) : efectosReel(principal)}
      abierta={abierta}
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

export function PasoVideo<E extends EstiloVideo | null>({
  numero, titulo, ayuda, todos = false, video, principal, onCambiar, publicacion, columna = false, children, pieza,
}: Props<E>) {
  const elijoYo = video.pista !== null;
  const musica = (
    <>
      {numero === undefined && <p className="paso-titulo">Música</p>}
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
  const letras = <LetrasDelReel video={video} principal={principal} pieza={pieza} abierta={pieza !== undefined} onCambiar={onCambiar} />;
  return (
    <fieldset className={columna ? "paso paso-video paso-video--columna" : numero === undefined ? "paso paso-video paso-video--suelto" : "paso paso-video"}>
      {numero !== undefined && <span className="paso-numero" aria-hidden="true">{numero}</span>}
      <div className="paso-cuerpo">
        <legend className="paso-titulo">{titulo ?? (principal ? "Estilo y música" : "Video para Reels")}</legend>
        <p className="paso-ayuda">
          {ayuda ?? (principal
            ? "El Director del Reel lo escribe desde tu documento en segundos, con cada dato verificado. Lo miras, lo apruebas y se descarga."
            : "Elige cómo empieza. Cuando apruebes la pieza, lo confirmas o lo cambias y ves al Director armarlo.")}
        </p>
        {children}

        <GaleriaEstilos elegido={video.estilo ?? ""} todos={todos} publicacion={publicacion} combinan={pieza?.combinan} textoIdeal={pieza && `Combina con tu ${pieza.nombre}`} onElegir={(id) => onCambiar({ ...video, estilo: id as EstiloVideo })} />

        {pieza?.fotos}
        {pieza ? letras : musica}
        {pieza ? musica : letras}
      </div>
    </fieldset>
  );
}
