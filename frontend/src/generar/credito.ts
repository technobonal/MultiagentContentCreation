/**
 * SD1f-4 · Crédito de la fuente (autor y licencia) en una línea, con la licencia elegida de una lista (lógica pura).
 *
 * La licencia sigue siendo texto libre en el contrato (2 a 120 caracteres): la lista solo evita errores de tipeo
 * en las comunes, y «Otra…» deja escribir cualquiera.
 */

export const LICENCIAS = [
  "Uso interno",
  "Todos los derechos reservados",
  "CC BY 4.0",
  "CC BY-SA 4.0",
  "CC BY-NC 4.0",
  "CC0 (dominio público)",
] as const;

export const OTRA = "__otra__";

/** Valor del desplegable para una licencia: la de la lista si coincide, si no «Otra…». */
export function opcionLicencia(licencia: string): string {
  const limpia = licencia.trim().toLowerCase();
  return LICENCIAS.find((l) => l.toLowerCase() === limpia) ?? OTRA;
}

export const creditoValido = (atribucion: string, licencia: string) =>
  atribucion.trim().length >= 2 && licencia.trim().length >= 2;

/** «guia docker · Uso interno»; lo que falta se nombra en vez de quedar en blanco. */
export function resumenCredito(atribucion: string, licencia: string): string {
  const autor = atribucion.trim() || "sin autor";
  const lic = licencia.trim() || "sin licencia";
  return `${autor} · ${lic}`;
}
