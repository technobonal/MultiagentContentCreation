/**
 * director.ts — RM1-d3 · Lógica pura del Director creativo en vivo (sin React).
 *
 * El backend (`POST /api/runs/{id}/video/guion`) responde en NDJSON: `inicio` → un `rol` por especialidad → `guion`
 * o `error`. Cada `rol` es una señal REAL: el modelo terminó de anotar esa especialidad. Es UN solo agente: los
 * chips muestran sus seis especialidades, no agentes distintos (decisión con Frank, 2026-12-11).
 * Las señales llegan muy juntas (~20 ms): `conRitmo` deja cada chip encendido un mínimo para que se lea, sin cambiar
 * el orden ni el contenido.
 */
import type { Escena, Guion } from "@video/guion";
import { pistaPorId } from "@video/sonido/biblioteca";
import { pedirNdjson } from "../lib/ndjson.ts";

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
  // VL1: una escena apenas el Director la cierra (o la cambia en un reintento), ya con el texto literal.
  | { readonly tipo: "escena"; readonly indice: number; readonly escena: Escena }
  // DM1: la pista de la biblioteca apenas el Director la elige (va después de las escenas).
  | { readonly tipo: "musica"; readonly pista: string }
  | { readonly tipo: "guion"; readonly guion: Guion; readonly modelo: string }
  | { readonly tipo: "error"; readonly motivos: readonly string[] };

/** Acción local (no viene del servidor): volver al guion automático. */
// `cerrando` es local (VL2c): el guion ya llegó y la mesa muestra el cierre antes de pasar al reproductor.
export type AccionDirector = MensajeDirector | { readonly tipo: "reiniciar" } | { readonly tipo: "cerrando" };

export interface EstadoDirector {
  readonly fase: "inactivo" | "trabajando" | "listo" | "error";
  readonly notas: Readonly<Partial<Record<RolDirector, string>>>;
  readonly guion: Guion | null;
  /** VL1: escenas que ya llegaron, en orden (el video se arma en vivo con ellas). */
  readonly escenas: readonly Escena[];
  /** VL2c: el guion llegó y la mesa muestra el cierre (sigue en fase `trabajando` hasta entregarlo). */
  readonly cerrando: boolean;
  /** DM1: la pista que eligió el Director (id de la biblioteca), o null. */
  readonly musica: string | null;
  readonly motivos: readonly string[];
}

export const DIRECTOR_INICIAL: EstadoDirector = {
  fase: "inactivo",
  notas: {},
  guion: null,
  escenas: [],
  cerrando: false,
  musica: null,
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
    case "escena":
      // En orden: reemplaza la del mismo lugar o suma la siguiente; un salto (falta la anterior) se ignora.
      if (e.fase !== "trabajando" || m.indice < 0 || m.indice > e.escenas.length) return e;
      return { ...e, escenas: [...e.escenas.slice(0, m.indice), m.escena, ...e.escenas.slice(m.indice + 1)] };
    case "musica":
      // Solo una pista que esta versión conoce (la biblioteca viaja con el frontend).
      return e.fase === "trabajando" && pistaPorId(m.pista) ? { ...e, musica: m.pista } : e;
    case "cerrando":
      return e.fase === "trabajando" ? { ...e, cerrando: true } : e;
    case "guion":
      return { ...e, fase: "listo", cerrando: false, guion: m.guion, escenas: m.guion.escenas, musica: m.guion.musica?.pista ?? null };
    case "error":
      return {
        ...e,
        fase: "error",
        cerrando: false,
        motivos: m.motivos.length
          ? m.motivos
          : ["El Director no pudo armar el guion."],
      };
    default:
      return e; // un mensaje nuevo del servidor que esta versión no conoce no rompe nada
  }
}

/** El rol que el Director está escribiendo ahora: el primero sin nota (los anota en este orden). */
export function rolEnCurso(e: EstadoDirector): RolDirector | null {
  if (e.fase !== "trabajando") return null;
  return ROLES_DIRECTOR.find((r) => !(r in e.notas)) ?? null;
}

/** Gesto de la herramienta mientras ejerce cada especialidad (mismas animaciones que los agentes del carrusel). */
export const GESTO: Readonly<Record<RolDirector, string>> = {
  retencion: "pensar",
  guion: "escribir",
  motion: "pintar",
  ritmo: "aprobar",
  plataforma: "revisar",
  accesibilidad: "revisar",
};

export interface AccionEnMesa {
  readonly herramienta: RolDirector;
  readonly gesto: string;
  readonly texto: string;
}

/**
 * VL2b · Qué está haciendo el Director AHORA, para su avatar en la mesa de armado. Solo señales reales: mientras
 * le falta anotar una especialidad, la piensa; con las seis anotadas, escribe la escena siguiente a las que llegaron.
 */
export function accionEnMesa(e: EstadoDirector, conMusica = true): AccionEnMesa | null {
  if (e.fase !== "trabajando") return null;
  if (e.cerrando) {
    return { herramienta: "ritmo", gesto: "aprobar", texto: conMusica ? "¡Video listo! Ahora, con música" : "¡Video listo!" };
  }
  const pista = pistaPorId(e.musica ?? undefined);
  if (pista) return { herramienta: "ritmo", gesto: "pintar", texto: `Eligiendo la música: ${pista.titulo}` };
  const rol = rolEnCurso(e);
  if (rol) return { herramienta: rol, gesto: GESTO[rol], texto: `Pensando como ${NOMBRE_ROL[rol].toLowerCase()}…` };
  return { herramienta: "guion", gesto: "escribir", texto: `Escribiendo la escena ${e.escenas.length + 1}…` };
}

type Esperar = (ms: number) => Promise<void>;
const esperarDe: Esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Entrega los mensajes en el mismo orden, con una pausa mínima tras cada `rol` (para que el chip se lea) y tras
 * cada `escena` (VL2a: para ver su animación de entrada). Nada se inventa: cada paso es una señal real del servidor,
 * solo que se muestra con calma (el modelo real termina en ~1,5 s).
 * VL2c: si hubo escenas en vivo, antes de entregar el `guion` avisa `cerrando` y deja ver el cierre de la mesa.
 */
export function conRitmo(
  entregar: (m: AccionDirector) => void,
  pausaMs = 600, // lo justo para ver el halo pasar de un chip al siguiente
  esperar: Esperar = esperarDe,
  pausaEscenaMs = 3000, // VL2b/F2: el Director vuela, imprime la foto, escribe con el láser y vuelve (~3 s)
  pausaCierreMs = 1800, // VL2c: «¡Video listo!» y la tira se ilumina antes del reproductor
  pausaMusicaMs = 2600, // DM1: el Director vuela a la tarjeta de la pista y la imprime con el láser
) {
  let cola = Promise.resolve();
  let huboEscenas = false;
  return (m: MensajeDirector): Promise<void> =>
    (cola = cola.then(async () => {
      if (m.tipo === "guion" && huboEscenas) {
        entregar({ tipo: "cerrando" });
        await esperar(pausaCierreMs);
      }
      entregar(m);
      if (m.tipo === "rol") await esperar(pausaMs);
      if (m.tipo === "musica") await esperar(pausaMusicaMs);
      if (m.tipo === "escena") {
        huboEscenas = true;
        await esperar(pausaEscenaMs);
      }
    }));
}

/** Con una música elegida por la persona, la del Director se reemplaza por esa (en la mesa y en el guion). */
export function conPista(entregar: (m: MensajeDirector) => unknown, pista: string | null): (m: MensajeDirector) => void {
  return (m) => {
    if (pista && m.tipo === "musica") entregar({ ...m, pista });
    else if (pista && m.tipo === "guion") entregar({ ...m, guion: { ...m.guion, musica: { pista } } });
    else entregar(m);
  };
}

/** Pide el guion y entrega cada línea NDJSON apenas llega. Cualquier falla termina en un mensaje `error`. */
export function pedirGuionDirector(
  runId: string,
  estilo: string,
  alMensaje: (m: MensajeDirector) => void,
  llamar: typeof fetch = fetch,
): Promise<void> {
  return pedirNdjson<MensajeDirector>(`/api/runs/${encodeURIComponent(runId)}/video/guion`, {
    cuerpo: { estilo },
    alMensaje,
    finales: ["guion"],
    sinConexion: "No se pudo conectar con el Director.",
    corte: "La conexión con el Director se cortó.",
    llamar,
  });
}
