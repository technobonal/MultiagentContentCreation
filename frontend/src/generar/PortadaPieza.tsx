/**
 * PortadaPieza.tsx — E3 · La portada real de una pieza, dibujada con su plantilla.
 *
 * Va dentro de un shadow root: todas las plantillas usan los mismos ids (degradados, recortes) y las mismas clases, y
 * en la galería conviven varios diseños; sin aislarlas, una tomaba los colores y las letras de otra.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { conAjustes } from "../lienzo/ajustesRun.ts";
import { esperarFuentes, parsearPlantilla } from "../lienzo/cargarPlantilla.ts";
import { pintarLienzo } from "../lienzo/pintarLienzo.ts";
import { eleccionDelRun, usePlantilla } from "../lienzo/usePlantilla.ts";
import { estadoDePortada, seDibuja, type Portada } from "./portada.ts";

const ID_LETRAS = "letras-de-portadas";

/** El navegador ignora los `@font-face` de un shadow root: se copian una sola vez al documento. */
export function registrarLetras(svg: string): void {
  let hoja = document.getElementById(ID_LETRAS);
  if (!hoja) {
    hoja = document.createElement("style");
    hoja.id = ID_LETRAS;
    document.head.append(hoja);
  }
  const nuevas = (svg.match(/@font-face\s*\{[^}]*\}/g) ?? []).filter((r) => !hoja.textContent?.includes(r));
  if (nuevas.length > 0) hoja.append(nuevas.join("\n"));
}

export function PortadaPieza({ portada }: { portada: Portada }) {
  const caja = useRef<HTMLSpanElement>(null);
  const [pintada, setPintada] = useState(false);
  const estado = useMemo(() => estadoDePortada(portada), [portada]);
  const eleccion = useMemo(() => conAjustes(eleccionDelRun(estado.plantilla), portada.ajustes), [estado, portada]);
  const { svg } = usePlantilla(estado.plantilla?.plantilla_id, eleccion);
  const dibujable = seDibuja(portada, estado);

  useEffect(() => {
    const raiz = caja.current && (caja.current.shadowRoot ?? caja.current.attachShadow({ mode: "open" }));
    if (!raiz || !svg || !dibujable) return;
    let vigente = true;
    registrarLetras(svg);
    void esperarFuentes().then(() => {
      if (!vigente) return;
      try {
        const dibujo = document.importNode(parsearPlantilla(svg), true);
        dibujo.removeAttribute("width");
        dibujo.removeAttribute("height");
        dibujo.style.cssText = "display:block;width:100%;height:auto";
        raiz.replaceChildren(dibujo);
        pintarLienzo(raiz, estado, undefined, { hebras: false }); // las hebras del Peluche no se ven a este tamaño
        setPintada(true);
      } catch {
        raiz.replaceChildren(); // sin dibujo, la tarjeta sigue diciendo qué pieza es
      }
    });
    return () => {
      vigente = false;
    };
  }, [svg, estado, dibujable]);

  return <span ref={caja} className={pintada ? "pieza-dibujo pieza-dibujo-lista" : "pieza-dibujo"} aria-hidden="true" inert />;
}
