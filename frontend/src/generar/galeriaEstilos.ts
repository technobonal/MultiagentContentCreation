/**
 * galeriaEstilos.ts — E1 · Lógica pura de la galería de estilos del Reel (sin React).
 *
 * Patrón UX: pocas tarjetas destacadas en el formulario (decidir rápido) y el resto en una galería con filtros por
 * tono («Más estilos»). La tarjeta elegida SIEMPRE está a la vista: si se eligió en la galería, ocupa el último lugar
 * de los destacados (la persona ve lo que eligió sin abrir nada).
 */
import { TONOS, type FichaEstilo, type Tono } from "@video/estilos/catalogo";
import { recomendada, type Publicacion } from "./publicacion.ts";

/** Cuántas tarjetas muestra el formulario; con más estilos aparece «Más estilos». */
export const DESTACADOS = 2;

/** R3 · Los recomendados para el tipo de publicación, primero (el resto conserva su orden). */
export const ordenarPorPublicacion = (catalogo: readonly FichaEstilo[], publicacion: Publicacion | undefined): readonly FichaEstilo[] =>
  publicacion === undefined
    ? catalogo
    : [...catalogo].sort((a, b) => Number(recomendada(b, publicacion)) - Number(recomendada(a, publicacion)));

export function estilosDestacados(
  catalogo: readonly FichaEstilo[],
  elegido: string,
  max = DESTACADOS,
): FichaEstilo[] {
  const primeros = catalogo.slice(0, max);
  if (primeros.some((f) => f.id === elegido)) return primeros;
  const ficha = catalogo.find((f) => f.id === elegido);
  return ficha ? [...primeros.slice(0, max - 1), ficha] : primeros;
}

/** Los tonos que tiene al menos un estilo, en el orden fijo de TONOS (un filtro vacío no se ofrece). */
export function tonosDisponibles(catalogo: readonly FichaEstilo[]): { id: Tono; nombre: string }[] {
  return TONOS.filter((t) => catalogo.some((f) => f.tonos.includes(t.id)));
}

/** null = todos. */
export function filtrarPorTono(catalogo: readonly FichaEstilo[], tono: Tono | null): FichaEstilo[] {
  return tono === null ? [...catalogo] : catalogo.filter((f) => f.tonos.includes(tono));
}

export const hayMasEstilos = (catalogo: readonly FichaEstilo[], max = DESTACADOS) => catalogo.length > max;
