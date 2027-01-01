// F1 · Foto real de la fuente dentro de una escena.
// Pedido de Frank (2027-01-01): la foto no se corta, se achica. Si su forma se parece a la de su lugar, lo llena; si no,
// va entera y el resto lo ocupa la misma foto desenfocada. Los marcos (`encajar`) toman la forma de la foto.
// <Img> de Remotion espera a que la foto cargue antes de mostrar el cuadro: el render nunca sale con un hueco.
import { useLayoutEffect, useState } from "react";
import { continueRender, delayRender, Img, interpolate, useCurrentFrame } from "remotion";
import type { Imagen } from "../guion";

const PERDIDA_MAX = 0.06; // hasta acá llenar el lugar no se nota como un corte
const medidas = new Map<string, number>(); // ancho / alto de las fotos ya vistas

/** Ancho / alto de la foto, o null mientras carga (el render la espera). */
export function useProporcion(src: string | undefined): number | null {
  const [, avisar] = useState(0);
  useLayoutEffect(() => {
    if (!src || medidas.has(src)) return;
    const espera = delayRender("Midiendo una foto");
    const img = new Image();
    img.onload = () => {
      if (img.naturalHeight > 0) medidas.set(src, img.naturalWidth / img.naturalHeight);
      avisar((n) => n + 1);
      continueRender(espera);
    };
    img.onerror = () => continueRender(espera);
    img.src = src;
    return () => {
      img.onload = img.onerror = null;
      continueRender(espera);
    };
  }, [src]);
  return src ? (medidas.get(src) ?? null) : null;
}

/** El rectángulo más grande con la forma de la foto que entra en `ancho` × `alto`. */
export function encajar(proporcion: number | null, ancho: number, alto: number): { ancho: number; alto: number } {
  if (proporcion === null) return { ancho, alto };
  const w = Math.min(ancho, alto * proporcion);
  return { ancho: Math.round(w), alto: Math.round(w / proporcion) };
}

interface Zona { x: number; y: number; ancho: number; alto: number }
const PANTALLA = { ancho: 1080, alto: 1920 };
/** A pantalla completa, la foto entera va arriba: el texto de estos estilos está de la mitad para abajo. */
const ZONA_PANTALLA: Zona = { x: 0, y: 190, ancho: 1080, alto: 1400 };

export const Foto: React.FC<{
  imagen: Imagen;
  filtro?: string;
  /** Tamaño del lugar que llena (por defecto, toda la pantalla). */
  caja?: { ancho: number; alto: number };
  /** Dónde va la foto entera dentro de ese lugar. */
  zona?: Zona;
  centrada?: boolean; // en vertical, dentro de la zona (si no, arriba)
  siempreEntera?: boolean; // el lugar tiene una forma que la cortaría igual
}> = ({ imagen, filtro = "", caja = PANTALLA, zona = ZONA_PANTALLA, centrada = false, siempreEntera = false }) => {
  const frame = useCurrentFrame();
  const proporcion = useProporcion(imagen.src);
  const avance = interpolate(frame, [0, 165], [0, 1], { extrapolateRight: "clamp" });
  const delLugar = caja.ancho / caja.alto;
  const entera = proporcion !== null && (siempreEntera || 1 - Math.min(proporcion, delLugar) / Math.max(proporcion, delLugar) > PERDIDA_MAX);
  // F2: `data-foto` marca la foto para que el láser del Director la «imprima» en la mesa de armado (no cambia el MP4).
  const fondo = (
    <Img
      src={imagen.src}
      alt={entera ? "" : imagen.alt}
      data-foto=""
      style={{
        position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover",
        // Desenfocada va quieta: moverla obliga a redibujar el filtro en cada cuadro.
        transform: `scale(${entera ? 1.15 : 1 + 0.05 * avance})`,
        filter: entera ? `${filtro} blur(30px) brightness(0.7)`.trim() : filtro || undefined,
      }}
    />
  );
  if (!entera) return fondo;
  const t = encajar(proporcion, zona.ancho, zona.alto);
  return (
    <>
      {fondo}
      <Img
        src={imagen.src}
        alt={imagen.alt}
        data-foto=""
        style={{
          position: "absolute", width: t.ancho, height: t.alto,
          left: zona.x + (zona.ancho - t.ancho) / 2, top: zona.y + (centrada ? (zona.alto - t.alto) / 2 : 0),
          transform: `scale(${0.96 + 0.04 * avance})`, filter: filtro || undefined,
        }}
      />
    </>
  );
};
