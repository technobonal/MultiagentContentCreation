/**
 * musica.ts — S4 · Elegir la pista del video (lógica pura, sin React).
 *
 * La biblioteca vive en video/public/sonido (CC0 y CC BY con crédito). Cada estilo trae una pista sugerida (★);
 * la persona puede cambiarla o elegir «Sin música». Mientras no elija nada, al cambiar de estilo cambia la sugerida.
 */
import type { Estilo, Guion } from "@video/guion";
import { PISTAS, pistaPorId, type Pista } from "@video/sonido/biblioteca";

export const ANIMOS = [
  { id: "energia", nombre: "Energía" },
  { id: "pop", nombre: "Pop" },
  { id: "retro", nombre: "Retro" },
  { id: "calma", nombre: "Calma" },
  { id: "brasil", nombre: "Brasil" },
  { id: "divertida", nombre: "Divertida" },
  { id: "dramatica", nombre: "Dramática" },
] as const;

export const nombreAnimo = (id: string): string => ANIMOS.find((a) => a.id === id)?.nombre ?? id;

/** La pista que mejor acompaña a cada estilo: la cinética pide pulso; el póster, algo retro; los efectos, energía. */
export const SUGERIDA: Record<Estilo, string> = {
  tipografia_cinetica: "funky-pop",
  poster_plano: "retro-synths",
  efectos_texto: "happy-dance", // E2: energía para los rebotes y los golpes del texto
  shonen: "drama", // E3: tensión de batalla para los golpes de manga
  acido: "super-computer", // E4: synth electrónico para el glitch y las cintas
  subtitulos: "bouncing", // E5: ritmo divertido de creador
  cristal: "transcendental", // E6: pop luminoso y fluido
  zine: "mutant-club", // E7: energía cruda, de garaje
  cromo: "love-love-love", // E8: pop brillante del cambio de milenio
  garabato: "small-town-pluto", // E9: pop juguetón, hecho a mano
};

/** undefined = la persona no eligió (va la sugerida del estilo); null = «Sin música»; string = la que eligió. */
export type EleccionMusica = string | null | undefined;

export function pistaElegida(eleccion: EleccionMusica, estilo: Estilo): Pista | null {
  if (eleccion === null) return null;
  return pistaPorId(eleccion ?? SUGERIDA[estilo]) ?? null;
}

export function pistasDe(animo: string): Pista[] {
  return PISTAS.filter((p) => p.animo === animo);
}

/** Ánimos que tienen al menos una pista, en el orden de ANIMOS. */
export function animosDisponibles(): (typeof ANIMOS)[number][] {
  return ANIMOS.filter((a) => PISTAS.some((p) => p.animo === a.id));
}

/** El guion con (o sin) música; no toca nada más. */
export function conMusica(guion: Guion, pista: Pista | null): Guion {
  const { musica: _, ...resto } = guion;
  return pista ? { ...resto, musica: { pista: pista.id } } : resto;
}

/** Segundos entre golpes, medidos en la pista (los mismos con los que el video se sincroniza). */
export function segundosPorGolpe(p: Pista): number {
  return p.golpes.length > 1 ? (p.golpes.at(-1)! - p.golpes[0]!) / (p.golpes.length - 1) : 0.5;
}

/** Texto corto de una pista: «Funky Pop · Energía · 121 BPM». */
export function describirPista(p: Pista): string {
  return `${p.titulo} · ${nombreAnimo(p.animo)} · ${Math.round(60 / segundosPorGolpe(p))} BPM`;
}
