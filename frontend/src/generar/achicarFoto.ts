/**
 * SD1f-6 · Achicar en el navegador una foto que no entraría (patrón Google Fotos / Canva): en vez de rechazarla
 * después de subir varios MB, se reduce ANTES y se avisa. El servidor sigue validando igual (firma, peso, píxeles).
 *
 * El tope del servidor es 10 MB (FOTO_MAX_BYTES): se apunta un poco por debajo. 4000 px de lado alcanzan para
 * Instagram (1080) y dejan margen para un póster A3 a 150 ppp (≈1750 × 2480).
 */
import { subirFoto } from "./api.ts";
import type { Foto, Respuesta } from "./api.ts";

export const BYTES_MAX = 9 * 1024 * 1024;
export const LADO_MAX = 4000;
const CALIDAD = 0.9;
const ESPERA_MAX_MS = 15000; // si el navegador no termina de decodificar, se sube el original (nunca se traba)
const LECTURA_MAX_MS = 30000;

/** Si el disco no entrega el archivo a tiempo: casi siempre es OneDrive/Drive bajándolo de la nube. */
export const MENSAJE_NUBE =
  "no se pudo leer del disco a tiempo. Si está en OneDrive o Google Drive (ícono de nube o de flechas), " +
  "ábrela una vez en la computadora o marca la carpeta «Mantener siempre en este dispositivo» y prueba de nuevo.";

/** La promesa o null si tarda más de `ms` (no la cancela: solo deja de esperarla). */
export function conTope<T>(promesa: Promise<T>, ms: number): Promise<T | null> {
  return Promise.race([promesa, new Promise<null>((ok) => setTimeout(() => ok(null), ms))]);
}

/**
 * Lee el archivo a memoria ANTES de subirlo. Un archivo «solo en la nube» (OneDrive Files On-Demand) se descarga
 * recién al leerlo: si eso se cuelga, la subida quedaba esperando sin aviso. Así se distingue «leer» de «subir».
 */
export async function leerArchivo(archivo: File, ms = LECTURA_MAX_MS): Promise<File | null> {
  try {
    const datos = await conTope(archivo.arrayBuffer(), ms);
    return datos === null ? null : new File([datos], archivo.name, { type: archivo.type });
  } catch {
    return null; // el sistema no lo dejó leer (archivo movido, permisos, nube sin conexión)
  }
}

const MB = (b: number) => `${(b / 1048576).toFixed(1)} MB`;

/** ¿Hay que achicarla antes de subir? Solo por peso: es lo único que el servidor rechazaría de una foto sana. */
export const necesitaAchicar = (bytes: number) => bytes > BYTES_MAX;

/** Medida destino (sin agrandar nunca); null si la foto ya entra tal cual. */
export function medidaParaSubir(bytes: number, ancho: number, alto: number): { ancho: number; alto: number } | null {
  const lado = Math.max(ancho, alto);
  if (bytes <= BYTES_MAX && lado <= LADO_MAX) return null;
  const escala = Math.min(1, LADO_MAX / lado);
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
}

/** JPEG achicado, o null si el navegador no pudo (se sube el original y el servidor dirá por qué no entra). */
async function achicar(archivo: File): Promise<File | null> {
  try {
    const bitmap = await createImageBitmap(archivo);
    const medida = medidaParaSubir(archivo.size, bitmap.width, bitmap.height);
    if (!medida) {
      bitmap.close();
      return archivo;
    }
    const lienzo = document.createElement("canvas");
    lienzo.width = medida.ancho;
    lienzo.height = medida.alto;
    const ctx = lienzo.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#fff"; // un PNG transparente pasa a JPEG sobre blanco (como el recorte del backend)
    ctx.fillRect(0, 0, medida.ancho, medida.alto);
    ctx.drawImage(bitmap, 0, 0, medida.ancho, medida.alto);
    bitmap.close();
    const blob = await new Promise<Blob | null>((ok) => lienzo.toBlob(ok, "image/jpeg", CALIDAD));
    if (!blob) return null;
    const nombre = archivo.name.replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], nombre, { type: "image/jpeg" });
  } catch {
    return null;
  }
}

/**
 * Sube una foto achicándola si hace falta. `nota` cuenta lo que se hizo («pesaba 14.2 MB: se achicó…») para
 * mostrarlo junto al resultado; el error del servidor, si lo hay, llega en la respuesta como siempre.
 */
export async function subirFotoAchicada(
  original: File,
  alPreparar: () => void = () => {},
): Promise<{ r: Respuesta<Foto>; nota: string | null }> {
  const archivo = await leerArchivo(original);
  if (archivo === null) return { r: { ok: false, error: MENSAJE_NUBE }, nota: null };
  // Solo se decodifica la que NO entraría por peso (el único tope que la frena): decodificar todas para medirlas
  // trababa la subida de capturas de 2-9 MB en el navegador. Los píxeles los sigue validando el servidor.
  if (!necesitaAchicar(archivo.size)) return { r: await subirFoto(archivo), nota: null };
  alPreparar();
  const lista = await conTope(achicar(archivo), ESPERA_MAX_MS);
  if (lista === null || lista === archivo) return { r: await subirFoto(archivo), nota: null };
  if (lista.size > BYTES_MAX) {
    return { r: { ok: false, error: `pesa ${MB(archivo.size)} y no se pudo achicar lo suficiente (máximo 10 MB).` }, nota: null };
  }
  return {
    r: await subirFoto(lista),
    nota: `«${archivo.name}» pesaba ${MB(archivo.size)}: se achicó a ${MB(lista.size)} para subirla.`,
  };
}
