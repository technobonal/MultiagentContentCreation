/**
 * laser.ts — VL2b · Geometría del láser del Director en la mesa de armado (lógica pura, sin DOM).
 *
 * El láser apunta a la palabra que está ENTRANDO de verdad en el reproductor: cada palabra del video lleva
 * `data-avance` (0 → 1, el avance de su animación real). El haz es un cono que sale de la mano del Director y abraza
 * la palabra; una línea de escaneo la recorre al mismo ritmo que entra.
 */

export interface Punto {
  readonly x: number;
  readonly y: number;
}

export interface Caja {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

// Por debajo, la palabra todavía no empezó; por encima, ya llegó y el láser pasa a la siguiente.
const EMPIEZA = 0.02;
const TERMINA = 0.97;

/** Índice de la palabra en curso: la última que empezó a entrar y no terminó; null si no hay ninguna. */
export function palabraEnCurso(avances: readonly number[]): number | null {
  for (let i = avances.length - 1; i >= 0; i--) {
    const a = avances[i] ?? 0;
    if (a > EMPIEZA && a < TERMINA) return i;
  }
  return null;
}

/**
 * Los tres puntos del cono: el origen y las dos esquinas de la caja que lo abren más, medidas como ángulo respecto
 * de la dirección al centro de la caja (así no hay salto en ±180°, esté la palabra donde esté).
 */
export function conoDelHaz(origen: Punto, caja: Caja): readonly [Punto, Punto, Punto] {
  const centro = { x: caja.x + caja.ancho / 2, y: caja.y + caja.alto / 2 };
  const dx = centro.x - origen.x;
  const dy = centro.y - origen.y;
  const esquinas: Punto[] = [
    { x: caja.x, y: caja.y },
    { x: caja.x + caja.ancho, y: caja.y },
    { x: caja.x, y: caja.y + caja.alto },
    { x: caja.x + caja.ancho, y: caja.y + caja.alto },
  ];
  const angulo = (p: Punto) => {
    const vx = p.x - origen.x;
    const vy = p.y - origen.y;
    return Math.atan2(dx * vy - dy * vx, dx * vx + dy * vy);
  };
  let min = esquinas[0]!;
  let max = esquinas[0]!;
  for (const p of esquinas) {
    if (angulo(p) < angulo(min)) min = p;
    if (angulo(p) > angulo(max)) max = p;
  }
  return [origen, min, max];
}

/** X de la línea de escaneo: recorre la palabra de izquierda a derecha al ritmo de su entrada. */
export const xEscaneo = (caja: Caja, avance: number): number =>
  caja.x + Math.min(1, Math.max(0, avance)) * caja.ancho;

// F2 · La foto que eligió el Director se «imprime» antes de las palabras: en la mesa, la escena arranca en pausa,
// el láser recorre la foto de arriba abajo (un velo se retira detrás de la línea) y recién después se reproduce.
export const FOTO_DESDE_MS = 250;
export const FOTO_DURA_MS = 750;
export const FOTO_FIN_MS = FOTO_DESDE_MS + FOTO_DURA_MS;

/** Avance del impreso de la foto (0 → 1) según los ms desde que llegó la escena. */
export const avanceFoto = (ms: number): number => Math.min(1, Math.max(0, (ms - FOTO_DESDE_MS) / FOTO_DURA_MS));

export type Objetivo = { readonly tipo: "palabra"; readonly indice: number } | { readonly tipo: "foto"; readonly avance: number } | null;

/** A qué apunta el láser ahora: la palabra que entra; si ninguna empezó todavía y hay foto, la foto que se imprime. */
export function objetivoLaser(avances: readonly number[], hayFoto: boolean, ms: number): Objetivo {
  const i = palabraEnCurso(avances);
  if (i !== null) return { tipo: "palabra", indice: i };
  const a = avanceFoto(ms);
  if (hayFoto && a > 0 && a < 1 && !avances.some((x) => x > EMPIEZA)) return { tipo: "foto", avance: a };
  return null;
}

/** Fracción de la foto que el velo todavía tapa (desde abajo): toda antes del impreso, nada al terminar. */
export const veloDeFoto = (hayFoto: boolean, ms: number): number => (hayFoto ? 1 - avanceFoto(ms) : 0);
