// S3 · El pulso de la música dentro de cada escena: las animaciones lo consultan para caer sobre el golpe.
// Sin música el contexto está vacío y cada estilo anima con sus tiempos de siempre.
import React, { createContext, useContext } from "react";
import { ventanaDePalabras } from "../medidas";

// Cuadros (relativos al inicio de la escena) donde cae cada golpe.
const PulsoContexto = createContext<number[]>([]);

export const ProveedorPulso: React.FC<{ golpes: number[]; children: React.ReactNode }> = ({ golpes, children }) => (
  <PulsoContexto.Provider value={golpes}>{children}</PulsoContexto.Provider>
);

export const usePulso = (): number[] => useContext(PulsoContexto);

/** Lo máximo que una animación espera al golpe siguiente. Con una pista lenta, cae en el medio golpe. */
export const ESPERA_MAX = 15;

/** El primer golpe en o después de `cuadro` (o el medio golpe, si falta mucho); sin música o sin golpes después, `sinMusica`. */
export function alGolpe(golpes: number[], cuadro: number, sinMusica = cuadro): number {
  const i = golpes.findIndex((g) => g >= cuadro);
  const golpe = golpes[i];
  if (golpe === undefined) return sinMusica;
  if (golpe - cuadro <= ESPERA_MAX) return golpe;
  const previo = golpes[i - 1] ?? golpe - ((golpes[i + 1] ?? golpe) - golpe);
  const medio = Math.round((previo + golpe) / 2);
  return medio >= cuadro ? medio : golpe;
}

/**
 * Cuándo entra cada palabra. Sin música: retraso + i·paso. Con música: la primera en un golpe y las siguientes en
 * subdivisiones del pulso (golpe, medio o cuarto) — la más lenta que deje entrar todas en `ventana` cuadros. Si ni el
 * cuarto alcanza (texto largo o pista lenta), se reparten parejo: terminar de escribirse a tiempo manda sobre el compás.
 */
export function entradasDePalabras(golpes: number[], cantidad: number, retraso: number, paso: number, ventana = ventanaDePalabras(cantidad)): number[] {
  const parejo = ventana / Math.max(1, cantidad - 1);
  const repartir = (primero: number, cada: number) => Array.from({ length: cantidad }, (_, i) => Math.round(primero + i * cada));
  if (golpes.length < 2) return repartir(retraso, Math.min(paso, parejo));
  const primero = alGolpe(golpes, retraso);
  const i0 = Math.max(0, golpes.findIndex((g) => g >= primero));
  const golpe = (golpes[i0 + 1] ?? 0) - (golpes[i0] ?? 0) > 0 ? golpes[i0 + 1]! - golpes[i0]! : golpes[1]! - golpes[0]!;
  const division = [1, 2, 4].find((d) => golpe / d <= parejo);
  return repartir(primero, division ? golpe / division : parejo);
}
