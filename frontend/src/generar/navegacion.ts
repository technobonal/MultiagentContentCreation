/**
 * Navegación entre las dos pantallas de «Generar» (T1): «Crear» (el formulario) y «Construcción» (el run en vivo).
 * El run va en la dirección (`#/run/<id>`): recargar o guardar el enlace vuelve al mismo carrusel, y el botón
 * «atrás» del navegador vuelve a «Crear». Funciones puras: se prueban sin navegador.
 */

const PREFIJO = "#/run/";
/** E1 · El ejemplo de un toque: tiene su dirección, así «atrás» vuelve al formulario y se puede compartir. */
export const HASH_EJEMPLO = "#/ejemplo";
// Un id de run del backend («run_3d43eee0»): letras, dígitos, _ y -. Cualquier otra cosa no se usa como run.
const ID_VALIDO = /^[A-Za-z0-9_-]{1,80}$/;

/** El run de la dirección, o "" si la dirección es la de «Crear» (o trae algo que no es un id). */
export function runDeHash(hash: string): string {
  if (!hash.startsWith(PREFIJO)) return "";
  let id: string;
  try {
    id = decodeURIComponent(hash.slice(PREFIJO.length));
  } catch {
    return "";
  }
  return ID_VALIDO.test(id) ? id : "";
}

/** La dirección de la pantalla de un run, o la de «Crear» si no hay run. */
export function hashDeRun(id: string): string {
  return id ? `${PREFIJO}${encodeURIComponent(id)}` : "#/";
}

/** P1 · El run de la vista de exportación (`#/exportar/<id>`), o "" si la dirección es otra. */
export function runDeExportar(hash: string): string {
  const prefijo = "#/exportar/";
  return hash.startsWith(prefijo) ? runDeHash(PREFIJO + hash.slice(prefijo.length)) : "";
}

/** P2a · ¿El servidor tiene (en memoria o guardado) este run? Sin red se asume que sí: no se inventa un «no existe». */
export async function runExiste(
  runId: string,
  llamar: (url: string) => Promise<Response> = fetch,
): Promise<boolean> {
  try {
    const r = await llamar(`/api/runs/${encodeURIComponent(runId)}/informe`);
    return r.status !== 404;
  } catch {
    return true;
  }
}

/** DS3: «#/catalogo» abre el catálogo de componentes (sin enlace en la interfaz). */
export function esCatalogo(hash: string): boolean {
  return hash === "#/catalogo";
}
