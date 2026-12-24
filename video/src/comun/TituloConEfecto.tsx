// R1 · Letras con efecto en el Reel (Peluche, Neón y Holográfico), con el MISMO CSS y los mismos filtros que el lienzo
// del carrusel y del póster (frontend/src/lienzo/efectos.ts): una sola fuente de verdad para el efecto. El texto es el
// del guion verificado; el efecto solo lo pinta. Entra entero con un rebote (las capas del efecto repiten el texto en
// `data-texto`: un revelado palabra por palabra las desarmaría).
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { continueRender, delayRender, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CSS_EFECTOS, FILTROS_3D } from "../../../frontend/src/lienzo/efectos";
import { laminaDe, pelajePara, type Lamina } from "../../../frontend/src/lienzo/peluche";
import { FREDOKA } from "./fuentes";
import type { EfectoReel } from "../guion";

/** Ancho medio de una letra en mayúsculas, en «em», para que el título entre en su caja. */
const RELACION: Record<EfectoReel, number> = { neon: 0.42, holografico: 0.42, peluche: 0.78 };

/** Letra que entra en el ancho y el alto dados (las mismas cuentas que `tamanoQueEntra`, con la relación del efecto). */
export function tamanoConEfecto(texto: string, efecto: EfectoReel, ancho: number, alto: number, max: number, min: number): number {
  const linea = 1.05;
  for (let t = max; t > min; t -= 2) {
    const porLinea = Math.max(1, Math.floor(ancho / (t * RELACION[efecto])));
    let lineas = 1;
    let largo = 0;
    for (const palabra of texto.split(/\s+/)) {
      const n = palabra.length + (largo ? 1 : 0);
      if (largo + n > porLinea && largo > 0) {
        lineas += 1;
        largo = palabra.length;
      } else largo += n;
    }
    if (lineas * t * linea <= alto) return t;
  }
  return min;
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
          l = laminaDe(el, pelajePara(fondo));
        } catch {
          l = null;
        }
        setLamina(l);
      };
      document.fonts.load(`700 100px "${FREDOKA}"`).then(listo, listo);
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
}> = ({ texto, efecto, tamano, retraso = 0, alinear = "left", fondo }) => {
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
      }}
    >
      <style>{CSS_EFECTOS}</style>
      {efecto === "peluche" ? (
        <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
          <defs dangerouslySetInnerHTML={{ __html: FILTROS_3D }} />
        </svg>
      ) : null}
      <div
        ref={ref}
        className={`impacto efecto efecto-${efecto}${lamina ? " con-hebras" : ""}`}
        data-texto={texto}
        style={{ fontSize: tamano, lineHeight: 1.05, textAlign: alinear }}
      >
        {texto}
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
