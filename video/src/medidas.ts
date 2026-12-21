// Medidas fijas del video (Reel 9:16 a 30 cuadros por segundo).
export const FPS = 30;
export const ANCHO = 1080;
export const ALTO = 1920;
// Cuadros que dura cada transición; se solapan con las escenas vecinas.
export const CUADROS_TRANSICION = 14;

/**
 * En cuántos cuadros terminan de entrar `cantidad` palabras: 8 por palabra hasta 40; un texto muy largo se estira un
 * poco (1,6 por palabra). Lo usan las animaciones (pulso.tsx) y la duración mínima de la escena (sincronia.ts): si una
 * cambia sin la otra, el corte llega con el texto a medio escribir (lo revisa `npm run qa`).
 */
export const ventanaDePalabras = (cantidad: number): number =>
  Math.max(Math.min(40, 8 * Math.max(0, cantidad - 1)), Math.round(1.6 * cantidad));
