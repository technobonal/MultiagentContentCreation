/**
 * SD1f-3 · Qué hacer con lo que la persona suelta o elige (lógica pura, sin React ni red).
 *
 * Una sola zona acepta todo: PDF/TXT/MD van a «Fuente» y JPG/PNG a «Tus fotos». Lo demás se rechaza con un
 * motivo que se entiende, en vez de fallar callado.
 */

export type Clase = "fuente" | "foto";

const FUENTES = [".pdf", ".md", ".txt"];
const FOTOS = [".jpg", ".jpeg", ".png"];

/** `accept` del selector de archivos: el mismo criterio que la zona. */
export const ACEPTA = [...FUENTES, ...FOTOS].join(",");

export function clasificar(nombre: string): Clase | null {
  const ext = /\.[^.]+$/.exec(nombre.toLowerCase())?.[0] ?? "";
  if (FUENTES.includes(ext)) return "fuente";
  if (FOTOS.includes(ext)) return "foto";
  return null;
}

export function repartir<T extends { name: string }>(archivos: readonly T[]): { fuentes: T[]; fotos: T[]; rechazados: string[] } {
  const fuentes: T[] = [];
  const fotos: T[] = [];
  const rechazados: string[] = [];
  for (const a of archivos) {
    const clase = clasificar(a.name);
    if (clase === "fuente") fuentes.push(a);
    else if (clase === "foto") fotos.push(a);
    else rechazados.push(a.name);
  }
  return { fuentes, fotos, rechazados };
}

export function textoRechazo(rechazados: readonly string[]): string | null {
  if (rechazados.length === 0) return null;
  const lista = rechazados.length === 1 ? `«${rechazados[0]}»` : `${rechazados.length} archivos`;
  return `${lista}: solo se aceptan fuentes PDF, TXT o MD y fotos JPG o PNG.`;
}

/** «1200 × 800» y si es vertical, horizontal o cuadrada (ayuda a elegir para la portada 4:5). */
export function medidaFoto(ancho: number, alto: number): string {
  const forma = Math.abs(ancho - alto) / Math.max(ancho, alto) < 0.05 ? "cuadrada" : alto > ancho ? "vertical" : "horizontal";
  return `${ancho} × ${alto} · ${forma}`;
}

/** SD1f-5 · Marca o desmarca una foto; el orden de las elegidas es el de los slides. Lleno el tope, no agrega. */
export function alternarFoto(elegidas: readonly string[], nombre: string, tope: number): string[] {
  if (elegidas.includes(nombre)) return elegidas.filter((n) => n !== nombre);
  return elegidas.length >= tope ? [...elegidas] : [...elegidas, nombre];
}
