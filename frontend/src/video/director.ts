/**
 * director.ts — RM1-d3 · Lógica pura del Director creativo en vivo (sin React).
 *
 * El backend (`POST /api/runs/{id}/video/guion`) responde en NDJSON: `inicio` → un `rol` por especialidad → `guion`
 * o `error`. Cada `rol` es una señal REAL: el modelo terminó de anotar esa especialidad. Es UN solo agente: los
 * chips muestran sus seis especialidades, no agentes distintos (decisión con Frank, 2026-12-11).
 * Las señales llegan muy juntas (~20 ms): `conRitmo` deja cada chip encendido un mínimo para que se lea, sin cambiar
 * el orden ni el contenido.
 */
import type { Guion } from "@video/guion";

export const ROLES_DIRECTOR = [
  "retencion",
  "guion",
  "motion",
  "ritmo",
  "plataforma",
  "accesibilidad",
] as const;
export type RolDirector = (typeof ROLES_DIRECTOR)[number];

export const NOMBRE_ROL: Readonly<Record<RolDirector, string>> = {
  retencion: "Retención",
  guion: "Guion",
  motion: "Motion",
  ritmo: "Ritmo",
  plataforma: "Plataforma",
  accesibilidad: "Accesibilidad",
};

export type MensajeDirector =
  | { readonly tipo: "inicio"; readonly roles: readonly string[] }
  | { readonly tipo: "rol"; readonly rol: string; readonly nota: string }
  | { readonly tipo: "guion"; readonly guion: Guion; readonly modelo: string }
  | { readonly tipo: "error"; readonly motivos: readonly string[] };

/** Acción local (no viene del servidor): volver al guion automático. */
export type AccionDirector = MensajeDirector | { readonly tipo: "reiniciar" };

export interface EstadoDirector {
  readonly fase: "inactivo" | "trabajando" | "listo" | "error";
  readonly notas: Readonly<Partial<Record<RolDirector, string>>>;
  readonly guion: Guion | null;
  readonly motivos: readonly string[];
}

export const DIRECTOR_INICIAL: EstadoDirector = {
  fase: "inactivo",
  notas: {},
  guion: null,
  motivos: [],
};

const esRol = (r: string): r is RolDirector =>
  (ROLES_DIRECTOR as readonly string[]).includes(r);

/** Reductor inmutable: un rol desconocido o repetido no cambia nada. */
export function reducirDirector(
  e: EstadoDirector,
  m: AccionDirector,
): EstadoDirector {
  switch (m.tipo) {
    case "reiniciar":
      return DIRECTOR_INICIAL;
    case "inicio":
      return { ...DIRECTOR_INICIAL, fase: "trabajando" };
    case "rol":
      if (!esRol(m.rol) || m.rol in e.notas) return e;
      return { ...e, notas: { ...e.notas, [m.rol]: m.nota } };
    case "guion":
      return { ...e, fase: "listo", guion: m.guion };
    case "error":
      return {
        ...e,
        fase: "error",
        motivos: m.motivos.length
          ? m.motivos
          : ["El Director no pudo armar el guion."],
      };
  }
}

/** El rol que el Director está escribiendo ahora: el primero sin nota (los anota en este orden). */
export function rolEnCurso(e: EstadoDirector): RolDirector | null {
  if (e.fase !== "trabajando") return null;
  return ROLES_DIRECTOR.find((r) => !(r in e.notas)) ?? null;
}

type Esperar = (ms: number) => Promise<void>;
const esperarDe: Esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Entrega los mensajes en el mismo orden, con una pausa mínima tras cada `rol` para que el chip se lea. */
export function conRitmo(
  entregar: (m: MensajeDirector) => void,
  pausaMs = 600, // lo justo para ver el halo pasar de un chip al siguiente
  esperar: Esperar = esperarDe,
) {
  let cola = Promise.resolve();
  return (m: MensajeDirector): Promise<void> =>
    (cola = cola.then(async () => {
      entregar(m);
      if (m.tipo === "rol") await esperar(pausaMs);
    }));
}

/** Pide el guion y entrega cada línea NDJSON apenas llega. Cualquier falla termina en un mensaje `error`. */
export async function pedirGuionDirector(
  runId: string,
  estilo: string,
  alMensaje: (m: MensajeDirector) => void,
  llamar: typeof fetch = fetch,
): Promise<void> {
  let r: Response;
  try {
    r = await llamar(`/api/runs/${encodeURIComponent(runId)}/video/guion`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ estilo }),
    });
  } catch {
    alMensaje({
      tipo: "error",
      motivos: ["No se pudo conectar con el Director."],
    });
    return;
  }
  if (!r.ok || !r.body) {
    const cuerpo = (await r.json().catch(() => null)) as {
      motivos?: string[];
      detail?: string;
    } | null;
    alMensaje({
      tipo: "error",
      motivos:
        cuerpo?.motivos ??
        (cuerpo?.detail ? [cuerpo.detail] : [`Error ${r.status}.`]),
    });
    return;
  }
  const lector = r.body.getReader();
  const decodificar = new TextDecoder();
  let resto = "";
  let terminado = false;
  try {
    for (;;) {
      const { value, done } = await lector.read();
      resto += decodificar.decode(value ?? new Uint8Array(), { stream: !done });
      const lineas = resto.split("\n");
      resto = done ? "" : lineas.pop()!;
      for (const linea of lineas) {
        if (!linea.trim()) continue;
        const m = JSON.parse(linea) as MensajeDirector;
        terminado ||= m.tipo === "guion" || m.tipo === "error";
        alMensaje(m);
      }
      if (done) break;
    }
  } catch {
    // Conexión cortada o una línea que no es JSON: se informa abajo como corte.
  }
  if (!terminado)
    alMensaje({
      tipo: "error",
      motivos: ["La conexión con el Director se cortó."],
    });
}
