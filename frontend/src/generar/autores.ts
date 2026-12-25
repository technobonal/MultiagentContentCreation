/**
 * autores.ts — UX2 · El autor de cada documento lo escribe la persona, nunca se inventa: antes salía del nombre del
 * archivo («salud.pdf» → «salud») y eso se publicaba. Se recuerda por documento, y los ya usados se ofrecen al escribir.
 */
const CLAVE = "autores-fuente";
const SUGERIDOS_MAX = 8;

function leer(): Record<string, string> {
  try {
    const mapa: unknown = JSON.parse(localStorage.getItem(CLAVE) ?? "{}");
    return typeof mapa === "object" && mapa !== null ? (mapa as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** El autor que la persona ya escribió para ese documento, o "". */
export const autorDe = (fuente: string): string => {
  const autor = Object.hasOwn(leer(), fuente) ? leer()[fuente] : "";
  return typeof autor === "string" ? autor : "";
};

export function recordarAutor(fuente: string, autor: string): void {
  if (!fuente || autor.trim().length < 2) return;
  try {
    const { [fuente]: _viejo, ...resto } = leer();
    localStorage.setItem(CLAVE, JSON.stringify({ ...resto, [fuente]: autor.trim() })); // el último usado queda al final
  } catch {
    // sin localStorage: se vuelve a escribir la próxima vez
  }
}

/** Autores ya usados, el más reciente primero y sin repetir. */
export const autoresUsados = (): string[] =>
  [...new Set(Object.values(leer()).filter((a) => typeof a === "string").reverse())].slice(0, SUGERIDOS_MAX);

/** ¿Es el autor que la versión anterior inventaba con el nombre del archivo? Uno así guardado no se reutiliza. */
export const esNombreDeArchivo = (autor: string, fuente: string): boolean =>
  autor.trim() !== "" && autor.trim() === fuente.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
