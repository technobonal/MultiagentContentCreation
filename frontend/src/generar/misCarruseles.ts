/**
 * SD1f · «Mis piezas»: cliente de `GET /api/runs` y textos de cada estado (lógica pura, sin React).
 */

export interface Carrusel {
  run_id: string;
  fecha: string | null;
  fuente: string;
  plantilla_id: string;
  estado: string;
  respaldadas: number | null;
  totales: number | null;
}

/** Tono del estado: «accion» pide algo a la persona; «error» falló; «listo» terminó; «curso» está en marcha. */
export type Tono = "accion" | "error" | "listo" | "curso";

const ESTADOS: Record<string, { texto: string; tono: Tono }> = {
  en_curso: { texto: "Generándose", tono: "curso" },
  esperando_decision: { texto: "Espera tu decisión", tono: "accion" },
  aprobada: { texto: "Aprobada", tono: "listo" },
  aprobada_sin_visto_bueno: { texto: "Aprobada sin arreglar", tono: "listo" },
  rechazada: { texto: "Rechazada", tono: "error" },
  // Se venció el plazo de la decisión: quedó sin aprobar.
  requiere_humano: { texto: "Quedó sin aprobar", tono: "error" },
  fallida: { texto: "Falló", tono: "error" },
  sin_fuente_verificada: { texto: "Sin documento para comparar", tono: "error" },
};

export function estadoCarrusel(estado: string): { texto: string; tono: Tono } {
  const conocido = ESTADOS[estado];
  if (conocido) return conocido;
  const texto = estado.replace(/_/g, " ");
  return { texto: texto.charAt(0).toUpperCase() + texto.slice(1), tono: "listo" };
}

/** «guia-docker.md» → «guia-docker»: el nombre sin extensión se lee mejor en la lista. */
export function nombreFuente(fuente: string): string {
  return fuente.replace(/\.(md|txt|pdf)$/i, "") || "Sin fuente";
}

export function textoRespaldo(c: Carrusel): string | null {
  if (c.respaldadas === null || c.totales === null || c.totales === 0) return null;
  return `${c.respaldadas} de ${c.totales} respaldadas`;
}

/** Lo que espera una decisión va primero; el resto queda del más nuevo al más viejo, como llegó. */
export const ordenar = (lista: readonly Carrusel[]): Carrusel[] => {
  const pide = (c: Carrusel) => estadoCarrusel(c.estado).tono === "accion";
  return [...lista.filter(pide), ...lista.filter((c) => !pide(c))];
};

export async function pedirMisCarruseles(llamar: typeof fetch = fetch): Promise<Carrusel[] | null> {
  try {
    const r = await llamar("/api/runs");
    if (!r.ok) return null;
    const json = (await r.json()) as { carruseles?: unknown };
    return Array.isArray(json.carruseles) ? (json.carruseles as Carrusel[]) : null;
  } catch {
    return null;
  }
}
