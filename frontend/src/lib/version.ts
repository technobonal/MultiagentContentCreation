// version.ts — ¿Esta pestaña es de una versión vieja de la app? (2026-12-07)
//
// El build incrusta la huella de los contratos (__HUELLA_CONTRATOS__, ver scripts/huella-contratos.mjs) y el servidor
// publica la suya en GET /api/version. Si no coinciden, la pestaña se abrió antes de reiniciar el servidor con
// contratos nuevos: en vez de cortar con «Evento inválido», se recarga sola (la dirección #/run/<id> se conserva).
// Si la persona está escribiendo, no se recarga: el cartel ofrece «Actualizar ahora».

declare const __HUELLA_CONTRATOS__: string | undefined;

export const HUELLA_PAGINA: string = typeof __HUELLA_CONTRATOS__ === "string" ? __HUELLA_CONTRATOS__ : "";

/**
 * El build de esta pestaña: el nombre con huella de su script principal (`index-<huella>.js`), que cambia con
 * CUALQUIER cambio del front (no solo de los contratos). En desarrollo (Vite) o en los tests no hay: "" no compara.
 */
export function paginaDeUrl(url: string): string {
  return /\/assets\/(index-[A-Za-z0-9_-]+\.js)(?:$|[?#])/.exec(url)?.[1] ?? "";
}
export const PAGINA_PROPIA: string = paginaDeUrl(import.meta.url);

type Llamar = (url: string, init?: RequestInit) => Promise<Response>;

/**
 * La versión del servidor («contratos|página») si es OTRA que la de esta pestaña; null si coincide, sin red o sin
 * huella propia (tests). Cuenta un cambio de contratos o un build nuevo de la página (cualquier cambio del front).
 */
async function huellaDistinta(llamar: Llamar, paginaPropia: string = PAGINA_PROPIA): Promise<string | null> {
  if (!HUELLA_PAGINA) return null;
  try {
    const r = await llamar("/api/version", { cache: "no-store" });
    if (!r.ok) return null;
    const datos = (await r.json()) as { contratos?: unknown; pagina?: unknown };
    if (typeof datos.contratos !== "string") return null;
    const pagina = typeof datos.pagina === "string" ? datos.pagina : "";
    const otrosContratos = datos.contratos !== HUELLA_PAGINA;
    const otraPagina = paginaPropia !== "" && pagina !== "" && pagina !== paginaPropia;
    return otrosContratos || otraPagina ? `${datos.contratos}|${pagina}` : null;
  } catch {
    return null;
  }
}

// Tope contra un bucle: si ya se recargó por ESA huella del servidor y la página sigue vieja, el build quedó atrasado
// (falta `npm run build`): recargar no lo arregla. Entonces no se recarga de nuevo y el error de contrato se ve.
const CLAVE_INTENTO = "version-recargada";

function yaSeIntento(huella: string, almacen: Pick<Storage, "getItem"> | null): boolean {
  try {
    return almacen?.getItem(CLAVE_INTENTO) === huella;
  } catch {
    return false;
  }
}

function anotarIntento(huella: string, almacen: Pick<Storage, "setItem"> | null): void {
  try {
    almacen?.setItem(CLAVE_INTENTO, huella);
  } catch {
    // sin almacenamiento: a lo sumo se recarga una vez más
  }
}

const almacenSesion = (): Storage | null => (typeof sessionStorage === "undefined" ? null : sessionStorage);

/** true solo si el servidor publica OTRA huella y recargar todavía puede arreglarlo (ver el tope de arriba). */
export async function paginaDesactualizada(
  llamar: Llamar = fetch,
  almacen: Pick<Storage, "getItem"> | null = almacenSesion(),
  paginaPropia: string = PAGINA_PROPIA,
): Promise<boolean> {
  const huella = await huellaDistinta(llamar, paginaPropia);
  return huella !== null && !yaSeIntento(huella, almacen);
}

/** ¿Hay algo escrito que una recarga perdería? (un campo con el foco o un texto largo sin enviar). */
export function hayEdicionEnCurso(doc: Document = document): boolean {
  // Por etiqueta y no con instanceof: así también se prueba sin un DOM completo.
  const activo = doc.activeElement as (Element & { value?: string; type?: string }) | null;
  const escribible = activo?.tagName === "TEXTAREA" || (activo?.tagName === "INPUT" && activo.type === "text");
  if (escribible && (activo?.value ?? "").trim() !== "") return true;
  return Array.from(doc.querySelectorAll("textarea")).some((t) => t.value.trim() !== "");
}

// Estado del cartel: un pequeño almacén para que cualquier parte de la app pueda pedir la revisión.
export type EstadoVersion = "al_dia" | "actualizando" | "nueva_disponible";
let estado: EstadoVersion = "al_dia";
const oyentes = new Set<(e: EstadoVersion) => void>();

export function estadoVersion(): EstadoVersion {
  return estado;
}

/** Solo para las pruebas: vuelve al estado inicial (el almacén vive en el módulo). */
export function reiniciarEstadoVersion(): void {
  estado = "al_dia";
}

export function escucharVersion(oyente: (e: EstadoVersion) => void): () => void {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
}

function cambiar(nuevo: EstadoVersion): void {
  estado = nuevo;
  oyentes.forEach((o) => o(nuevo));
}

export const ESPERA_RECARGA_MS = 900; // lo justo para leer el cartel

/** Recarga ya, mostrando antes el cartel «actualizando». */
export function actualizarPagina(recargar: () => void = () => location.reload()): void {
  cambiar("actualizando");
  setTimeout(recargar, ESPERA_RECARGA_MS);
}

/**
 * Pregunta al servidor y, si la pestaña es vieja, se actualiza (o avisa, si hay edición en curso).
 * Devuelve true si la pestaña es vieja: quien llama no debe seguir (por ejemplo, no mostrar el error de contrato).
 */
export async function revisarVersion(
  llamar: Llamar = fetch,
  recargar?: () => void,
  doc: Document = document,
  almacen: Pick<Storage, "getItem" | "setItem"> | null = almacenSesion(),
): Promise<boolean> {
  if (estado === "actualizando") return true;
  const huella = await huellaDistinta(llamar);
  if (huella === null || yaSeIntento(huella, almacen)) return false;
  if (hayEdicionEnCurso(doc)) {
    cambiar("nueva_disponible");
  } else {
    anotarIntento(huella, almacen);
    actualizarPagina(recargar);
  }
  return true;
}
