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
