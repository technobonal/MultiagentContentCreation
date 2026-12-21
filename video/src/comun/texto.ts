// Parte un texto en palabras y marca las que caen dentro de `destacar`.
// `destacar` tiene que ser una subcadena literal de `texto` (lo verifica el código, nunca el LLM).

export type Palabra = { texto: string; destacada: boolean };

export const partirPalabras = (texto: string, destacar?: string): Palabra[] => {
  const inicio = destacar ? texto.indexOf(destacar) : -1;
  const fin = inicio >= 0 && destacar ? inicio + destacar.length : -1;
  const palabras: Palabra[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto)) !== null) {
    const a = m.index;
    const b = a + m[0].length;
    palabras.push({ texto: m[0], destacada: inicio >= 0 && a < fin && b > inicio });
  }
  return palabras;
};

/**
 * Tamaño de letra para que `texto` entre en una caja de `ancho` × `alto` (px), sin pasar de `max` ni bajar de `min`.
 * Estimación por área: cada letra ocupa ~`relacion` × tamaño de ancho y cada línea `interlineado` × tamaño de alto
 * (con un 15 % de holgura por las palabras que no completan la línea). Así una frase larga no se sale de la pantalla.
 * La palabra más larga siempre entra en una línea (aunque haya que bajar de `min`): `anchoLetra` es lo que ocupa cada
 * una de sus letras.
 */
export const tamanoQueEntra = (
  texto: string,
  { ancho, alto, max, min, relacion = 0.62, interlineado = 1.05, anchoLetra = relacion }: {
    ancho: number; alto: number; max: number; min: number; relacion?: number; interlineado?: number; anchoLetra?: number;
  },
): number => {
  const letras = Math.max(1, texto.length);
  const larga = Math.max(1, ...texto.split(/\s+/).map((p) => p.length));
  const ideal = Math.sqrt((alto * 0.85 * ancho) / (letras * relacion * interlineado));
  return Math.floor(Math.min(Math.max(min, Math.min(max, ideal)), ancho / (larga * anchoLetra)));
};

/** Tamaño del número grande de un dato: todas sus cifras entran en `ancho`. */
export const tamanoNumero = (numero: number, ancho: number, max: number, anchoCifra = 0.62): number =>
  Math.min(max, Math.floor(ancho / (anchoCifra * Math.max(1, String(numero).length))));

/**
 * El número que cuenta, con `avance` de 0 a 1. Termina SIEMPRE en el valor exacto de la fuente: conserva los decimales
 * (4,5 no puede mostrarse como 5) y usa la coma o el punto que trae el texto.
 */
export const contarHasta = (avance: number, { numero, texto }: { numero: number; texto: string }): string => {
  const exacto = String(numero);
  const decimales = exacto.split(".")[1]?.length ?? 0;
  const valor = (avance * numero).toFixed(decimales);
  return texto.includes(exacto.replace(".", ",")) ? valor.replace(".", ",") : valor;
};
