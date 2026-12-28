/**
 * ideas.ts — E3 · Qué hacer después con un documento que ya dio una pieza (lógica pura, sin IA ni cupo).
 *
 * Primero, los formatos que ese documento todavía no tiene; después, otro enfoque del mismo contenido. Usar una idea
 * solo completa el formulario: quien genera es la persona.
 */
import type { Entrega } from "./api.ts";
import type { PiezaHecha } from "./portada.ts";
import type { Publicacion } from "./publicacion.ts";

/** Lo que una idea deja elegido en el formulario. */
export interface Propuesta {
  readonly fuente: string;
  readonly entrega: Entrega;
  readonly publicacion?: Publicacion;
}
export interface Idea extends Propuesta {
  readonly titulo: string;
  readonly texto: string;
}
export interface Hecha {
  readonly fuente: string;
  readonly pieza: PiezaHecha;
  readonly publicacion?: Publicacion | null;
}

const FORMATOS: Readonly<Record<PiezaHecha, { titulo: string; texto: string }>> = {
  poster: { titulo: "Hazlo póster", texto: "La idea más fuerte en una sola página, lista para imprimir o mandar por mensaje." },
  reel: { titulo: "Conviértelo en Reel", texto: "Las mismas ideas en un video corto, para quien prefiere mirar antes que leer." },
  carrusel: { titulo: "Cuéntalo en 6 slides", texto: "Un carrusel te da lugar para explicarlo paso a paso." },
};
const ENFOQUES: readonly { publicacion: Publicacion; titulo: string; texto: string }[] = [
  { publicacion: "tips", titulo: "Saca los mejores tips", texto: "Los consejos y datos más útiles, uno por slide: de esos que se guardan." },
  { publicacion: "educativo", titulo: "Enséñalo como una mini clase", texto: "El mismo tema explicado desde cero, para quien recién empieza." },
  { publicacion: "noticia", titulo: "Cuéntalo como noticia", texto: "Abre con la novedad y deja los detalles para después." },
];

/** Las ideas para `ultima`, sin repetir lo que `hechas` ya muestra de ese mismo documento. */
export function ideasPara(ultima: Hecha, hechas: readonly Hecha[]): Idea[] {
  const { fuente } = ultima;
  const mias = [ultima, ...hechas.filter((h) => h.fuente === fuente)];
  const piezas = new Set(mias.map((h) => h.pieza));
  const enfoques = new Set(mias.filter((h) => h.pieza === "carrusel").map((h) => h.publicacion));
  return [
    ...(["poster", "reel", "carrusel"] as const).filter((p) => !piezas.has(p)).map((p) => ({
      ...FORMATOS[p], fuente, entrega: p,
      // El tipo de publicación se conserva; el póster no lo usa.
      ...(p !== "poster" && ultima.publicacion ? { publicacion: ultima.publicacion } : {}),
    })),
    ...ENFOQUES.filter((e) => !enfoques.has(e.publicacion)).map((e) => ({ ...e, fuente, entrega: "carrusel" as const })),
  ];
}
