// R1/R2 · Letras con efecto en el Reel (los 16 del carrusel), con el MISMO CSS y los mismos filtros que el lienzo
// del carrusel y del póster (frontend/src/lienzo/efectos.ts): una sola fuente de verdad para el efecto. El texto es el
// del guion verificado; el efecto solo lo pinta. Entra entero con un rebote (las capas del efecto repiten el texto en
// `data-texto`: un revelado palabra por palabra las desarmaría).
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { continueRender, delayRender, getRemotionEnvironment, spring, useCurrentFrame, useCurrentScale, useVideoConfig } from "remotion";
import { CON_VOLUMEN, CSS_EFECTOS, FILTROS_3D, trozosMarcador } from "../../../frontend/src/lienzo/efectos";
import { enTurno, laminaDe, pelajePara, type Lamina } from "../../../frontend/src/lienzo/peluche";
import { LETRAS } from "../../../frontend/src/lienzo/tamanoLetra";
import { FREDOKA } from "./fuentes";
import { conTalla, topeDeTalla, type TextoDeEscena } from "./texto";
import type { EfectoReel } from "../guion";

/** Ancho medio de una letra en mayúsculas, en «em», para que el título entre en su caja: Bebas (angosta) en casi
 * todos; los materiales engordan la letra con un trazo; los de volumen usan Fredoka (ancha) y el Peluche, más aire. */
const RELACION: Partial<Record<EfectoReel, number>> = {
  marcador: 0.46, globo: 0.46, aurora: 0.46, purpurina: 0.46, galaxia: 0.46, lava: 0.46, liquido: 0.46, eclipse: 0.46,
  inflado: 0.6, gelatina: 0.6, peluche: 0.74,
};
const relacion = (efecto: EfectoReel) => RELACION[efecto] ?? 0.42;

/** Luminancia aproximada (0 a 1) de un color #RRGGBB. */
const luz = (hex: string) => {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

/** Colores `--ef-*` del efecto (en el carrusel los pone cada plantilla), en paleta aurora: sobre el fondo oscuro del
 * Reel, letra clara con sombra violeta; sobre un fondo de color (`fondo`), sombra en tinta; sobre uno claro (crema),
 * letra en tinta con sombra magenta. */
function coloresEfecto(fondo: string | undefined): React.CSSProperties {
  const tinta = "#0A0D18";
  const c = !fondo
    ? { "--ef-tinta": "#F4F6FB", "--ef-sombra": "#8B5CF6", "--ef-acento": "#FF4D9D", "--ef-sobre": "#FFFFFF", "--ef-corte": "#22D3EE" }
    : luz(fondo) > 0.6
      ? { "--ef-tinta": "#14103A", "--ef-sombra": "#FF4D9D", "--ef-acento": "#FF4D9D", "--ef-sobre": "#FFFFFF", "--ef-corte": "#8B5CF6" }
      : { "--ef-tinta": "#FFFFFF", "--ef-sombra": tinta, "--ef-acento": tinta, "--ef-sobre": "#FFFFFF", "--ef-corte": "#22D3EE" };
  return c as React.CSSProperties;
}

/** Renglones que ocupa el texto con esa letra; Infinity si la palabra más larga no entra en uno («FIDALIA»). */
function lineasConEfecto(texto: string, efecto: EfectoReel, ancho: number, tamano: number): number {
  const palabras = texto.split(/\s+/);
  const porLinea = Math.max(1, Math.floor(ancho / (tamano * relacion(efecto))));
  if (Math.max(...palabras.map((p) => p.length)) > porLinea) return Infinity;
  let lineas = 1;
  let largo = 0;
  for (const palabra of palabras) {
    const n = palabra.length + (largo ? 1 : 0);
    if (largo + n > porLinea && largo > 0) {
      lineas += 1;
      largo = palabra.length;
    } else largo += n;
  }
  return lineas;
}

/** Alto (px) del título con efecto: para los paneles que se ajustan a su texto. */
export const altoConEfecto = (texto: string, efecto: EfectoReel, ancho: number, tamano: number): number =>
  Math.round(Math.min(12, lineasConEfecto(texto, efecto, ancho, tamano)) * tamano * 1.05);

/** Letra que entra en el ancho y el alto dados (las mismas cuentas que `tamanoQueEntra`, con la relación del efecto).
 * Con la escena entera, respeta el tamaño que eligió la persona y lo que la achicó la revisión previa al MP4. */
export function tamanoConEfecto(de: TextoDeEscena, efecto: EfectoReel, ancho: number, alto: number, max: number, min: number): number {
  const { texto, letra = 1 } = typeof de === "string" ? { texto: de } : de;
  let t = topeDeTalla(de, max);
  while (t > min && lineasConEfecto(texto, efecto, ancho, t) * t * 1.05 > alto) t -= 2;
  return Math.floor(letra * conTalla(de, Math.max(t, min), LETRAS[efecto].pequena));
}

/**
 * Peluche con las hebras dibujadas del lienzo (peluche.ts). Remotion monta la escena antes de mostrarla (oculta, con
 * ancho 0): ahí no hay renglones que medir. Por eso se espera a que el título tenga tamaño (ResizeObserver) y recién
 * entonces se frena el render (`delayRender`), se dibujan las hebras con Fredoka ya cargada y se sigue cuando React
 * las pintó. El pelaje se elige según el fondo, como en el carrusel. Sin canvas queda el filtro de respaldo.
 */
function useHebras(activo: boolean, texto: string, tamano: number, fondo: string | undefined) {
  const ref = useRef<HTMLDivElement | null>(null);
  const espera = useRef<number | null>(null);
  // A qué tamaño se ve el video (1 en el MP4): una miniatura no necesita el pelo en tamaño real.
  const escala = useRef(1);
  escala.current = useCurrentScale({ dontThrowIfOutsideOfRemotion: true });
  // undefined = todavía no se intentó; null = no se pudo (queda el filtro de respaldo).
  const [lamina, setLamina] = useState<Lamina | null | undefined>(undefined);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!activo || !el) return;
    let vigente = true;
    let pedido = false;
    const intentar = () => {
      if (pedido || !vigente || el.offsetWidth === 0) return;
      pedido = true;
      espera.current = delayRender("Hebras del Peluche");
      const listo = () => {
        if (!vigente) return;
        let l: Lamina | null = null;
        try {
          l = laminaDe(el, pelajePara(fondo), escala.current);
        } catch {
          l = null;
        }
        setLamina(l);
      };
      // En pantalla, de a una: diez miniaturas juntas trababan el primer toque. En el MP4, enseguida.
      const dibujar = () => (getRemotionEnvironment().isRendering ? listo() : void enTurno(listo));
      document.fonts.load(`700 100px "${FREDOKA}"`).then(dibujar, dibujar);
    };
    intentar();
    const obs = new ResizeObserver(intentar);
    obs.observe(el);
    return () => {
      vigente = false;
      obs.disconnect();
      if (espera.current !== null) {
        continueRender(espera.current);
        espera.current = null;
      }
    };
  }, [activo, texto, tamano, fondo]);
  // El render sigue recién cuando React ya pintó las hebras (o el respaldo): si no, la captura salía sin pelo.
  useEffect(() => {
    if (lamina === undefined || espera.current === null) return;
    continueRender(espera.current);
    espera.current = null;
  }, [lamina]);
  return { ref, lamina: lamina ?? null };
}

export const TituloConEfecto: React.FC<{
  texto: string;
  efecto: EfectoReel;
  tamano: number;
  retraso?: number;
  alinear?: "left" | "center";
  fondo?: string; // color detrás del título: elige el pelaje del Peluche
  numero?: boolean; // cifra gigante: usa los filtros `-g` (con Peluche entra completa, sin contar, y lleva hebras)
}> = ({ texto, efecto, tamano, retraso = 0, alinear = "left", fondo, numero = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const entra = spring({ frame: frame - retraso, fps, config: { damping: 11, stiffness: 140 } });
  const { ref, lamina } = useHebras(efecto === "peluche", texto, tamano, fondo);
  return (
    <div
      className="plantilla-svg"
      style={{
        position: "relative",
        transform: `scale(${0.6 + 0.4 * entra})`,
        transformOrigin: alinear === "center" ? "50% 50%" : "0 50%",
        opacity: Math.min(1, entra * 1.4),
        ...coloresEfecto(fondo),
      }}
    >
      <style>{CSS_EFECTOS}</style>
      {CON_VOLUMEN.has(efecto) ? (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <defs dangerouslySetInnerHTML={{ __html: FILTROS_3D }} />
        </svg>
      ) : null}
      <div
        ref={ref}
        className={`impacto efecto efecto-${efecto}${numero ? " numero" : ""}${lamina ? " con-hebras" : ""}`}
        data-texto={texto}
        style={{ fontSize: tamano, lineHeight: 1.05, textAlign: alinear }}
      >
        {numero ? texto : <TextoDelEfecto texto={texto} efecto={efecto} />}
        {lamina ? (
          <img
            className="hebras"
            alt=""
            aria-hidden="true"
            src={lamina.url}
            style={{ position: "absolute", left: lamina.x, top: lamina.y, width: lamina.ancho, height: lamina.alto, maxWidth: "none", zIndex: 1 }}
          />
        ) : null}
      </div>
    </div>
  );
};

/** El texto tal cual; con el Marcador, el trozo clave va en su marca (como `ponerTexto` en el lienzo). */
const TextoDelEfecto: React.FC<{ texto: string; efecto: EfectoReel }> = ({ texto, efecto }) => {
  const trozos = efecto === "marcador" ? trozosMarcador(texto) : null;
  if (!trozos) return <>{texto}</>;
  return (
    <>
      {trozos[0]}
      <span className="marca-efecto">{trozos[1]}</span>
      {trozos[2]}
    </>
  );
};
