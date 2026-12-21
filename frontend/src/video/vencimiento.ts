/**
 * vencimiento.ts — SD2 · Los videos se borran solos de la nube a los 30 días (lo decide el servidor). Acá, los textos:
 * la fecha se dice desde el primer día y con el día exacto, para que nadie pierda un video sin haberlo sabido.
 */
export interface VideoPorVencer {
  readonly run_id: string;
  readonly fuente: string;
  readonly vence: string;
  readonly url: string;
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** «20 de enero» (con el año solo si no es el actual). */
export function fechaLarga(iso: string, hoy = new Date()): string {
  const f = new Date(iso);
  const año = f.getFullYear() === hoy.getFullYear() ? {} : ({ year: "numeric" } as const);
  return f.toLocaleDateString("es", { day: "numeric", month: "long", ...año });
}

/** «hoy», «mañana» o «en 5 días», contando días de calendario. */
export function cuantoFalta(iso: string, hoy = new Date()): string {
  const dia = (f: Date) => new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime();
  const dias = Math.round((dia(new Date(iso)) - dia(hoy)) / DIA_MS);
  if (dias <= 0) return "hoy";
  return dias === 1 ? "mañana" : `en ${dias} días`;
}

/** La línea junto a la descarga; vacía si el video no vence. */
export function textoVence(vence: string | null | undefined, hoy = new Date()): string {
  return vence ? `Guardado hasta el ${fechaLarga(vence, hoy)}: descargalo antes.` : "";
}

/** SD2 · Lo que subió la persona también se borra solo. Con varias fotos, se dice la fecha de la primera que se va. */
export function textoSubida(vence: string | null | undefined, hoy = new Date()): string {
  return vence ? `Se borra sola el ${fechaLarga(vence, hoy)}. Lo que ya creaste con ella no se pierde.` : "";
}

export function textoFotos(fotos: readonly { vence?: string | null }[], hoy = new Date()): string {
  const primera = fotos.map((f) => f.vence).filter((v): v is string => Boolean(v)).sort()[0];
  if (!primera) return "";
  return fotos.length === 1 ? textoSubida(primera, hoy) : `Tus fotos se borran solas; la primera, el ${fechaLarga(primera, hoy)}.`;
}

/** Los videos de esta persona que se borran pronto ([] si no hay o el servidor no respondió). */
export async function pedirPorVencer(llamar: typeof fetch = fetch): Promise<VideoPorVencer[]> {
  try {
    const r = await llamar("/api/videos/por-vencer");
    const json = r.ok ? ((await r.json()) as { videos?: unknown }) : {};
    return Array.isArray(json.videos) ? (json.videos as VideoPorVencer[]) : [];
  } catch {
    return [];
  }
}
