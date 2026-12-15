/**
 * SD1f-6 · Tira «Fotos del carrusel»: qué foto va en cada hueco de imagen, por slide. Lógica pura, sin React.
 *
 * `porSlide` = {slide: archivo} de TUS fotos; un hueco sin entrada lo llena el PDF (si hay permiso) o queda sin foto.
 * Se guarda por número de slide (no por nombre de campo): así sirve igual con cualquier plantilla y con «Automática».
 */
import { nombreRol } from "./vistaPrevia.ts";

export interface HuecoImagen {
  slide: number;
  rol: string;
}

export type FotosPorSlide = Record<number, string>;

/** Los huecos de las plantillas de hoy (las tres iguales): para «Automática», cuando todavía no hay plantilla. */
export const HUECOS_POR_DEFECTO: HuecoImagen[] = [
  { slide: 1, rol: "gancho" },
  { slide: 2, rol: "segundo_gancho" },
  { slide: 3, rol: "desarrollo" },
  { slide: 4, rol: "desarrollo" },
  { slide: 5, rol: "cierre" },
];

/**
 * c5-8f · Los lugares de foto del Reel solo: portada y escenas 2 y 3 (nunca el cierre: un Reel tiene al menos 4
 * escenas). El mismo tope que `MAX_FOTOS_REEL` del backend y de contracts/validate.py.
 */
export const HUECOS_REEL: HuecoImagen[] = [
  { slide: 1, rol: "escena" },
  { slide: 2, rol: "escena" },
  { slide: 3, rol: "escena" },
];

/** Rótulo corto del hueco: «Portada» para el 1, el rol para el cierre, «Escena N» en el Reel y «Slide N» si no. */
export function rotuloHueco(h: HuecoImagen): string {
  if (h.slide === 1) return "Portada";
  if (h.rol === "escena") return `Escena ${h.slide}`;
  if (h.rol === "cierre") return nombreRol(h.rol);
  return `Slide ${h.slide}`;
}

/** Solo lo que cae en un hueco que existe (al cambiar de plantilla no viaja una foto a un slide sin hueco). */
export function depurar(porSlide: FotosPorSlide, huecos: readonly HuecoImagen[]): FotosPorSlide {
  const validos = new Set(huecos.map((h) => h.slide));
  return Object.fromEntries(Object.entries(porSlide).filter(([s]) => validos.has(Number(s))));
}

/** El slide donde está la foto, o null. */
export function slideDe(porSlide: FotosPorSlide, archivo: string): number | null {
  const hallado = Object.entries(porSlide).find(([, a]) => a === archivo);
  return hallado ? Number(hallado[0]) : null;
}

/**
 * Tocar una de «Tus fotos»: si ya está en la tira, sale (toque = alternar). Si no, va al hueco activo (el que la
 * persona tocó con +) o al primer hueco libre. Sin hueco libre, no cambia nada.
 */
export function tocarFoto(
  porSlide: FotosPorSlide,
  archivo: string,
  huecos: readonly HuecoImagen[],
  activo: number | null,
): FotosPorSlide {
  const actual = slideDe(porSlide, archivo);
  if (actual !== null) return quitar(porSlide, actual);
  const destino = activo ?? huecos.find((h) => !(h.slide in porSlide))?.slide;
  return destino === undefined ? porSlide : { ...porSlide, [destino]: archivo };
}

export function quitar(porSlide: FotosPorSlide, slide: number): FotosPorSlide {
  const { [slide]: _fuera, ...resto } = porSlide;
  return resto;
}

/** Saca una foto borrada de la tira, esté donde esté. */
export function sinArchivo(porSlide: FotosPorSlide, archivo: string): FotosPorSlide {
  const s = slideDe(porSlide, archivo);
  return s === null ? porSlide : quitar(porSlide, s);
}

/** `recursos.imagenes` del pedido, en orden de slide. */
export function imagenesDe(porSlide: FotosPorSlide, licencia: string): { archivo: string; slide: number; licencia: string }[] {
  return Object.entries(porSlide)
    .map(([s, archivo]) => ({ archivo, slide: Number(s), licencia }))
    .sort((a, b) => a.slide - b.slide);
}

/** Para la vista previa: la URL de cada hueco en el orden de la plantilla (null = sin foto tuya). */
export function urlsPorHueco(porSlide: FotosPorSlide, huecos: readonly HuecoImagen[]): (string | null)[] {
  return huecos.map((h) => (porSlide[h.slide] ? urlFoto(porSlide[h.slide] ?? "", 640) : null));
}

/** Elegir una foto para un hueco desde su selector: si ya estaba en otro hueco, se MUEVE (una foto, un lugar). */
export function ponerEn(porSlide: FotosPorSlide, slide: number, archivo: string): FotosPorSlide {
  return { ...sinArchivo(porSlide, archivo), [slide]: archivo };
}

/** URL de una foto tuya; con `ancho`, su miniatura (160, 320 o 640): la original pesa varios MB y trababa la tira. */
export const urlFoto = (nombre: string, ancho?: 160 | 320 | 640) =>
  `/api/fotos/${encodeURIComponent(nombre)}${ancho ? `?ancho=${ancho}` : ""}`;

/** Arrastrar un hueco sobre otro: intercambian sus fotos (si el destino está vacío, la foto se mueve). */
export function intercambiar(porSlide: FotosPorSlide, desde: number, hacia: number): FotosPorSlide {
  const a = porSlide[desde];
  if (a === undefined || desde === hacia) return porSlide;
  const b = porSlide[hacia];
  const salida = { ...porSlide, [hacia]: a };
  if (b === undefined) delete salida[desde];
  else salida[desde] = b;
  return salida;
}

/** Cursor de llenado: el primer hueco vacío DESPUÉS de `desde` (dando la vuelta); null si la tira está llena. */
export function siguienteVacio(porSlide: FotosPorSlide, huecos: readonly HuecoImagen[], desde = 0): number | null {
  const orden = [...huecos.filter((h) => h.slide > desde), ...huecos.filter((h) => h.slide <= desde)];
  return orden.find((h) => !(h.slide in porSlide))?.slide ?? null;
}

/** Tocar una foto de la biblioteca con el cursor en `cursor`: la pone ahí (moviéndola si estaba en otro hueco).
 *  Si ya era la de ese hueco, la saca (tocar de nuevo = deshacer). Devuelve la tira y dónde queda el cursor. */
export function llenar(
  porSlide: FotosPorSlide,
  huecos: readonly HuecoImagen[],
  cursor: number,
  archivo: string,
): { tira: FotosPorSlide; cursor: number | null } {
  if (porSlide[cursor] === archivo) return { tira: quitar(porSlide, cursor), cursor };
  const tira = ponerEn(porSlide, cursor, archivo);
  return { tira, cursor: siguienteVacio(tira, huecos, cursor) };
}

/** «Autocompletar»: llena los huecos vacíos, en orden, con tus fotos que todavía no están en la tira. */
export function autocompletar(porSlide: FotosPorSlide, huecos: readonly HuecoImagen[], fotos: readonly string[]): FotosPorSlide {
  const usadas = new Set(Object.values(porSlide));
  const libres = fotos.filter((f) => !usadas.has(f));
  const salida = { ...porSlide };
  for (const h of huecos) {
    if (h.slide in salida) continue;
    const f = libres.shift();
    if (f === undefined) break;
    salida[h.slide] = f;
  }
  return salida;
}
