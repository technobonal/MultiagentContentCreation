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

/** Un texto suelto (la marca, una unidad: siempre a su medida) o una escena, con lo que cambia su letra. */
export type TextoDeEscena = string | { texto: string; letra?: number; talla?: "pequena" | "mediana" | "grande" };

const MINIMO_PEQUENA = 40; // px en un cuadro de 1080: más chico no se lee en el teléfono
/** TL3 · «Pequeña» achica la letra ya calculada; «grande» sube el tope y el texto crece solo si entra en su caja. */
export const topeDeTalla = (de: TextoDeEscena, max: number): number =>
  typeof de !== "string" && de.talla === "grande" ? Math.round(max * 1.25) : max;
export const conTalla = (de: TextoDeEscena, tamano: number, pequena = 0.8): number =>
  typeof de !== "string" && de.talla === "pequena" ? Math.max(Math.min(tamano, MINIMO_PEQUENA), tamano * pequena) : tamano;

/**
 * Tamaño de letra para que `texto` entre en una caja de `ancho` × `alto` (px), sin pasar de `max` ni bajar de `min`.
 * Estimación por área: cada letra ocupa ~`relacion` × tamaño de ancho y cada línea `interlineado` × tamaño de alto
 * (con un 15 % de holgura por las palabras que no completan la línea). Así una frase larga no se sale de la pantalla.
 * La palabra más larga siempre entra en una línea (aunque haya que bajar de `min`): `anchoLetra` es lo que ocupa cada
 * una de sus letras.
 *
 * Recibe la escena (o un texto suelto): si la revisión previa al MP4 tuvo que achicarla (`letra`), el tamaño baja igual.
 */
export const tamanoQueEntra = (
  de: TextoDeEscena,
  { ancho, alto, max, min, relacion = 0.62, interlineado = 1.05, anchoLetra = relacion }: {
    ancho: number; alto: number; max: number; min: number; relacion?: number; interlineado?: number; anchoLetra?: number;
  },
): number => {
  const { texto, letra = 1 } = typeof de === "string" ? { texto: de } : de;
  const letras = Math.max(1, texto.length);
  const larga = Math.max(1, ...texto.split(/\s+/).map((p) => p.length));
  const tope = topeDeTalla(de, max);
  const ideal = Math.sqrt((alto * 0.85 * ancho) / (letras * relacion * interlineado));
  return Math.floor(letra * conTalla(de, Math.min(Math.max(min, Math.min(tope, ideal)), ancho / (larga * anchoLetra))));
};

const LETRAS_ETIQUETA = 24;
/** E4-3 · La marca en la etiqueta chica de arriba: un nombre largo queda en sus primeras palabras enteras. */
export function marcaCorta(marca: string): string {
  if (marca.length <= LETRAS_ETIQUETA || marca.startsWith("@")) return marca; // un usuario cortado sería de otro
  const corte = marca.slice(0, LETRAS_ETIQUETA + 1).lastIndexOf(" ");
  return marca.slice(0, corte > 0 ? corte : LETRAS_ETIQUETA);
}

/** Una cifra tal como está escrita: «12.500» vale 12500, «4,5» vale 4.5. */
export type Cifra = { fin: number; valor: number; escrito: string; miles: string; coma: string; decimales: number };

// En orden: 1) «12 500»: con espacio no se sabe si es un número o dos («Torre 1 120 unidades»), así que no se usa;
// 2) miles con punto o coma, con o sin decimales; 3) número común. Fechas y versiones («12.05.2024») no son cifras.
const CIFRA = /(?<!\d)(?<!\d[.,])(?:(\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?!\d)(?:[.,]\d+)*)|([1-9]\d{0,2}([.,])\d{3}(?:\3\d{3})*)((?!\3)[.,]\d+)?|(\d+)([.,]\d+)?)(?![.,]?\d)/g;

/** Las cifras del texto, en orden. La misma lectura que `cifras` de backend/app/video/guion.py y contracts/validate.py. */
export function cifras(texto: string): Cifra[] {
  return [...texto.matchAll(CIFRA)].filter((m) => m[1] === undefined).map((m) => {
    const miles = m[3] ?? "";
    const entero = m[2]?.split(miles).join("") ?? m[5] ?? "0";
    const resto = m[4] ?? m[6] ?? "";
    return { fin: m.index + m[0].length, valor: Number(`${entero}.${resto.slice(1) || "0"}`), escrito: m[0], miles, coma: resto.slice(0, 1), decimales: Math.max(0, resto.length - 1) };
  });
}

type ConNumero = { numero: number; texto: string; letra?: number };

/**
 * El número que cuenta, con `avance` de 0 a 1. Termina SIEMPRE como está escrito en el texto (4,5 no puede mostrarse
 * como 5, ni 12.500 como 12.5) y mientras cuenta usa los mismos separadores.
 */
export const contarHasta = (avance: number, { numero, texto }: ConNumero): string => {
  const cifra = cifras(texto).find((c) => c.valor === numero);
  if (avance >= 1) return cifra?.escrito ?? String(numero);
  const [entero = "0", decimales] = (avance * numero).toFixed(cifra?.decimales ?? 0).split(".");
  const conMiles = cifra?.miles ? entero.replace(/\B(?=(\d{3})+$)/g, cifra.miles) : entero;
  return decimales ? conMiles + (cifra?.coma ?? ".") + decimales : conMiles;
};

/** Cuántos caracteres ocupa el número ya terminado de contar (más si la escena va con la letra achicada). */
export const largoNumero = (escena: ConNumero): number => contarHasta(1, escena).length / (escena.letra ?? 1);

/** Tamaño del número grande de un dato: todas sus cifras entran en `ancho`. */
export const tamanoNumero = (escena: ConNumero, ancho: number, max: number, anchoCifra = 0.62): number =>
  Math.min(max, Math.floor(ancho / (anchoCifra * largoNumero(escena))));
