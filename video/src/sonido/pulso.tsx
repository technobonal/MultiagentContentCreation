// S3 · El pulso de la música dentro de cada escena: las animaciones lo consultan para caer sobre el golpe.
// Sin música el contexto está vacío y cada estilo anima con sus tiempos de siempre.
import React, { createContext, useContext } from "react";

// Cuadros (relativos al inicio de la escena) donde cae cada golpe.
const PulsoContexto = createContext<number[]>([]);

export const ProveedorPulso: React.FC<{ golpes: number[]; children: React.ReactNode }> = ({ golpes, children }) => (
  <PulsoContexto.Provider value={golpes}>{children}</PulsoContexto.Provider>
);

export const usePulso = (): number[] => useContext(PulsoContexto);

/** El primer golpe en o después de `cuadro`; sin música (o sin golpes después), `sinMusica`. */
export function alGolpe(golpes: number[], cuadro: number, sinMusica = cuadro): number {
  return golpes.find((g) => g >= cuadro) ?? sinMusica;
}

/**
 * Cuándo entra cada palabra. Sin música: retraso + i·paso. Con música: la primera en un golpe y las siguientes en
 * subdivisiones del pulso (golpe, medio o cuarto) — la más lenta que deje entrar todas en `ventana` cuadros.
 */
export function entradasDePalabras(golpes: number[], cantidad: number, retraso: number, paso: number, ventana = 75): number[] {
  if (golpes.length < 2 || cantidad === 0) return Array.from({ length: cantidad }, (_, i) => retraso + i * paso);
  const primero = alGolpe(golpes, retraso);
  const i0 = golpes.indexOf(primero);
  const golpe = ((golpes[Math.min(i0 + 1, golpes.length - 1)] ?? primero) - primero) || (golpes[1] ?? 0) - (golpes[0] ?? 0);
  const division = [1, 2, 4].find((d) => ((cantidad - 1) * golpe) / d <= ventana) ?? 4;
  return Array.from({ length: cantidad }, (_, i) => Math.round(primero + (i * golpe) / division));
}
