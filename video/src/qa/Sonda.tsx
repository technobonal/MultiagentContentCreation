// QA automático de estilos: la composición «QA» congela el video justo antes de cada corte (un panel por escena, uno
// al lado del otro) y la sonda mide el texto en el DOM, letra por letra. El resultado sale por consola y lo lee
// scripts/qa-estilos.mjs; la misma imagen sirve de hoja de contacto. No participa del reproductor ni del MP4.
import React, { useLayoutEffect, useRef, useState } from "react";
import { AbsoluteFill, continueRender, delayRender, Freeze } from "remotion";
import { ALTO, ANCHO, CUADROS_TRANSICION, FPS, type Guion } from "../guion";
import { planDeVideo } from "../sonido/sincronia";
import { Video } from "../Video";
import { medirPanel, type Fallo } from "./medir";

/** Tiempo que el texto completo tiene que quedar quieto antes del corte para poder leerse. */
export const CUADROS_LECTURA = Math.round(FPS * 0.5);
export const MARCA_SONDA = "QA_ESTILOS ";

/** El cuadro del video donde se mira cada escena: medio segundo antes de que empiece la transición de salida. */
export function cuadrosDePrueba(guion: Guion): number[] {
  const plan = planDeVideo(guion);
  return plan.llegadas.map((_, i) => (plan.llegadas[i + 1] !== undefined ? plan.llegadas[i + 1]! - CUADROS_TRANSICION : plan.total) - CUADROS_LECTURA);
}

export const Sonda: React.FC<{ guion: Guion }> = ({ guion }) => {
  const raiz = useRef<HTMLDivElement>(null);
  const [espera] = useState(() => delayRender("QA: medir los textos"));
  const cuadros = cuadrosDePrueba(guion);
  const plan = planDeVideo(guion);
  useLayoutEffect(() => {
    // Con las tipografías cargadas y un cuadro ya dibujado, las medidas son las del video final.
    void document.fonts.ready.then(() => new Promise((listo) => setTimeout(listo, 150))).then(() => {
      const paneles = [...(raiz.current?.children ?? [])];
      const fallos: (Fallo & { escena: number; tipoEscena: string })[] = paneles.flatMap((panel, i) => {
        const escena = guion.escenas[i];
        return escena ? medirPanel(panel, escena, guion).map((f) => ({ ...f, escena: i + 1, tipoEscena: escena.tipo })) : [];
      });
      console.log(MARCA_SONDA + JSON.stringify({ paneles: paneles.length, fallos, cuadros: plan.cuadros, total: plan.total }));
      continueRender(espera);
    });
  }, [espera, guion, plan]);
  return (
    <AbsoluteFill ref={raiz}>
      {cuadros.map((cuadro, i) => (
        <div key={i} style={{ position: "absolute", left: i * ANCHO, top: 0, width: ANCHO, height: ALTO, overflow: "hidden" }}>
          <Freeze frame={cuadro}>
            <Video guion={guion} />
          </Freeze>
        </div>
      ))}
    </AbsoluteFill>
  );
};
