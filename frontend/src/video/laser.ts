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

// RV3 (2026-12-25, pedido de Frank en run_4dc6555d: «no se ve al agente moverse con las letras»). El Director vuela
// con cada palabra que entra, se para justo debajo de ella y cambia de rol (y de herramienta) con cada palabra.
export const ROLES_EN_PALABRA = ["guion", "motion", "ritmo", "retencion", "plataforma", "accesibilidad"] as const;

/** El rol con el que el Director trabaja la palabra `i` (rotan, para que se vea el equipo de especialidades). */
export const rolDePalabra = (i: number): (typeof ROLES_EN_PALABRA)[number] =>
  ROLES_EN_PALABRA[((i % ROLES_EN_PALABRA.length) + ROLES_EN_PALABRA.length) % ROLES_EN_PALABRA.length]!;

/**
 * Borde de abajo del bloque de texto al que pertenece la palabra: baja renglón por renglón mientras estén pegados.
 * El Director se para ahí, así no tapa los renglones que todavía va a escribir.
 */
export function sueloDelTexto(cajas: readonly Caja[], actual: Caja): number {
  let suelo = actual.y + actual.alto;
  for (const c of [...cajas].sort((a, b) => a.y - b.y)) {
    if (c.y >= actual.y && c.y <= suelo + actual.alto * 0.8) suelo = Math.max(suelo, c.y + c.alto);
  }
  return suelo;
}

/** Dónde se para el Director (centro de su cuerpo): debajo del texto, siguiendo la línea de escaneo, sin salir de la mesa. */
export function puntoPiloto(caja: Caja, avance: number, ancho: number, alto: number, radio = 30, suelo = caja.y + caja.alto): Punto {
  const x = xEscaneo(caja, avance);
  return {
    x: Math.min(ancho - radio, Math.max(radio, x)),
    y: Math.min(alto - radio, Math.max(radio, suelo + radio + 8)),
  };
}

/** Un paso de acercamiento suave (el vuelo no salta: recorre una fracción de lo que falta en cada cuadro). */
export const acercar = (desde: Punto, hacia: Punto, k = 0.16): Punto => ({
  x: desde.x + (hacia.x - desde.x) * k,
  y: desde.y + (hacia.y - desde.y) * k,
});

// Siete de los diez estilos (y los títulos con efecto) no informan `data-avance`: sin eso el láser y el Director se
// quedaban quietos. Para esos, el avance de cada palabra se estima por tiempo: entran en orden durante ~1,8 s.
const SINTETICO_DESDE_MS = 350;
const SINTETICO_TOTAL_MS = 1800;

// Con foto, las palabras esperan a que termine de imprimirse y van algo más rápido, para llegar antes del cambio de escena.
const SINTETICO_CON_FOTO_MS = 1450;

/** Avance estimado (0 → 1) de la palabra `i` de `n` a los `ms` de entrar la escena. */
export function avanceSintetico(i: number, n: number, ms: number, hayFoto = false): number {
  const desde = hayFoto ? FOTO_FIN_MS : SINTETICO_DESDE_MS;
  const paso = Math.min(450, (hayFoto ? SINTETICO_CON_FOTO_MS : SINTETICO_TOTAL_MS) / Math.max(1, n));
  return Math.min(1, Math.max(0, (ms - desde - i * paso) / paso));
}

/** ¿La caja pisa alguna de las otras? (el sello, sobre las palabras ya escritas) */
export const pisaAlguna = (caja: Caja, otras: readonly Caja[]): boolean =>
  otras.some((o) => caja.x < o.x + o.ancho && o.x < caja.x + caja.ancho && caja.y < o.y + o.alto && o.y < caja.y + caja.alto);

/** Ms desde que entra la escena hasta que el láser terminó de escribirla: recién ahí aparece el sello. */
export const finDeEscritura = (hayFoto: boolean): number =>
  hayFoto ? FOTO_FIN_MS + SINTETICO_CON_FOTO_MS : SINTETICO_DESDE_MS + SINTETICO_TOTAL_MS;

/** Avance con el que se escribe una palabra: nunca antes que el láser ni antes de que el video la haga entrar. */
export const avanceEscrito = (real: number | null, estimado: number): number =>
  real === null ? estimado : Math.min(real, estimado);

/**
 * Franja vertical (desde, hasta) que destapa cada palabra de un bloque: con aire para acentos, sombras y pelos, pero
 * sin pasar de la mitad del camino al renglón vecino (si no, asoma el renglón que el láser todavía no escribió).
 */
export function franjasDeRenglon(cajas: readonly Pick<Caja, "y" | "alto">[]): readonly (readonly [number, number])[] {
  const centro = (c: Pick<Caja, "y" | "alto">) => c.y + c.alto / 2;
  return cajas.map((c) => {
    let desde = c.y - c.alto * 0.3;
    let hasta = c.y + c.alto * 1.3;
    for (const otra of cajas) {
      const salto = centro(otra) - centro(c);
      if (Math.abs(salto) < c.alto * 0.4) continue; // mismo renglón
      if (salto > 0) hasta = Math.min(hasta, centro(c) + salto / 2);
      else desde = Math.max(desde, centro(c) + salto / 2);
    }
    return [desde, hasta] as const;
  });
}

/** Rectángulo de una palabra ya (o a medio) escribir, en píxeles propios del elemento que la contiene. */
export interface TrozoEscrito {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

/**
 * RV3b · Máscara CSS que deja ver solo lo que el láser ya escribió (pedido de Frank: «al pasar el láser vayan
 * colocándose las palabras»). Un trozo por palabra; sin trozos, no se ve nada todavía.
 */
export function mascaraEscrita(trozos: readonly TrozoEscrito[]): Record<"image" | "position" | "size", string> {
  if (trozos.length === 0) return { image: "linear-gradient(transparent, transparent)", position: "0 0", size: "100% 100%" };
  const px = (v: number) => `${v.toFixed(1)}px`;
  return {
    image: trozos.map(() => "linear-gradient(#000, #000)").join(", "),
    position: trozos.map((t) => `${px(t.x)} ${px(t.y)}`).join(", "),
    size: trozos.map((t) => `${px(t.ancho)} ${px(t.alto)}`).join(", "),
  };
}
