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
 */
export const tamanoQueEntra = (
  texto: string,
  { ancho, alto, max, min, relacion = 0.62, interlineado = 1.05 }: {
    ancho: number; alto: number; max: number; min: number; relacion?: number; interlineado?: number;
  },
): number => {
  const letras = Math.max(1, texto.length);
  const ideal = Math.sqrt((alto * 0.85 * ancho) / (letras * relacion * interlineado));
  return Math.round(Math.max(min, Math.min(max, ideal)));
};
