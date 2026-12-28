/**
 * portada.ts — E3 · Los datos de la portada de una pieza (`GET /api/runs/{id}/portada`) y cómo se vuelven un dibujo.
 *
 * El servidor manda solo los eventos que cambian el slide 1; acá pasan por el mismo reductor que el lienzo, así la
 * portada se ve como la pieza terminada, con los retoques que se le hicieron después.
 */
import { estadoConAjustes, type AjustesRun } from "../lienzo/ajustesRun.ts";
import { crearEstadoInicial, reducirTodos } from "../timeline/reducer.ts";
import type { Estado, Evento } from "../timeline/types.ts";
import type { Publicacion } from "./publicacion.ts";

export type PiezaHecha = "carrusel" | "poster" | "reel";

export interface Portada {
  readonly pieza: PiezaHecha;
  readonly titulo: string;
  readonly publicacion?: Publicacion | null;
  readonly eventos: readonly Evento[];
  readonly ajustes: AjustesRun;
}

// Las que ya mostró la galería: al abrir una pieza se ve su portada mientras llega el resto (`AbriendoPieza`).
const vistas = new Map<string, Portada>();
export const portadaVista = (runId: string): Portada | undefined => vistas.get(runId);

/** null si no se pudo leer: la tarjeta queda con el nombre del documento, sin error en la cara. */
export async function pedirPortada(runId: string, llamar: typeof fetch = fetch): Promise<Portada | null> {
  try {
    const r = await llamar(`/api/runs/${encodeURIComponent(runId)}/portada`);
    if (!r.ok) return null;
    const p = (await r.json()) as Portada;
    if (!Array.isArray(p.eventos)) return null;
    vistas.set(runId, p);
    return p;
  } catch {
    return null;
  }
}

/** El estado del lienzo con el slide 1 pintado. Los eventos llegan salteados y el reductor los quiere seguidos. */
export function estadoDePortada(p: Portada): Estado {
  const seguidos = p.eventos.map((e, i) => ({ ...e, seq: i + 1 }) as Evento);
  return { ...estadoConAjustes(reducirTodos(crearEstadoInicial(), seguidos), p.ajustes), slideActivo: 1 };
}

/** La foto del slide 1 (la primera que se colocó), o null. Un Reel la usa de portada. */
export function fotoDePortada(runId: string, p: Portada): string | null {
  const foto = p.eventos.find((e) => e.tipo === "colocar_imagen");
  return foto?.tipo === "colocar_imagen"
    ? `/api/runs/${encodeURIComponent(runId)}/imagenes/${encodeURIComponent(foto.payload.referencia)}`
    : null;
}

/** ¿Hay algo para dibujar? Una pieza que falló al principio no tiene diseño o no tiene textos. Un Reel no es un SVG. */
export const seDibuja = (p: Portada, e: Estado): boolean =>
  p.pieza !== "reel" && e.plantilla !== null && Object.keys(e.lienzo.textos[1] ?? {}).length > 0;
