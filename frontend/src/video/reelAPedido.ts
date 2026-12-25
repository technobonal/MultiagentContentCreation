/**
 * reelAPedido.ts — RV3i · El Reel que se pide DESPUÉS, desde un póster o un carrusel ya aprobado (lógica pura).
 *
 * La persona elige estilo, música y letras (nada viene decidido) y su elección se guarda sobre el estado del run,
 * como si la hubiera pedido en el formulario: el estudio, la mesa y el MP4 la leen del mismo lugar de siempre.
 */
import type { Estilo, Guion } from "@video/guion";
import type { PedidoVideo } from "../generar/api.ts";
import type { Estado } from "../timeline/types.ts";
import { fotoDeSlide } from "./guionDesdeEstado.ts";

/** Lo que se elige acá: lo del formulario y, además, si el Reel lleva las fotos de la pieza (sin valor, sí). */
export type PedidoReel = PedidoVideo & { sinFotos?: boolean };

/** Elegir → armar a la vista → estrenado; «estudio» es editarlo con el Director. */
export type EtapaReel = "elegir" | "armar" | "estrenado" | "estudio";

export function conPedido(estado: Estado, pedido: PedidoReel | null): Estado {
  if (!pedido || !estado.run) return estado;
  const { reel_efecto: _e, reel_efecto_en: _l, ...run } = estado.run;
  return {
    ...estado,
    run: {
      ...run,
      reel_estilo: pedido.estilo,
      ...(pedido.efecto ? { reel_efecto: pedido.efecto } : {}),
      ...(pedido.efectoEn ? { reel_efecto_en: pedido.efectoEn } : {}),
    },
  };
}

/**
 * RV3j · Los estilos de Reel que combinan con cada familia de diseño (mismo lenguaje visual), del más parecido al menos.
 * La familia es la palabra que lleva el id de la plantilla (`poster_evento_manga_4x5`, `ig_carrusel_pasos_manga_…`).
 */
const COMBINAN: Readonly<Record<string, readonly Estilo[]>> = {
  bento: ["cristal", "tipografia_cinetica"],
  capsula: ["subtitulos", "poster_plano"],
  collage: ["zine", "garabato"],
  editorial: ["zine", "poster_plano"],
  geometric: ["poster_plano", "tipografia_cinetica"], // geometrica (carrusel) y geometrico (póster)
  kira: ["garabato", "shonen"],
  manga: ["shonen"],
  minimal: ["efectos_texto", "poster_plano"],
  neobrutal: ["acido", "poster_plano"],
  retro: ["poster_plano", "zine"],
  vanguardia: ["acido", "tipografia_cinetica"],
  y2k: ["cromo", "cristal"],
};
const SIN_FAMILIA: readonly Estilo[] = ["tipografia_cinetica", "efectos_texto"]; // los diseños base: tinta y aurora

export function estilosQueCombinan(plantillaId: string | undefined): readonly Estilo[] {
  if (!plantillaId) return [];
  const familia = Object.keys(COMBINAN).find((f) => plantillaId.includes(`_${f}`));
  return familia ? COMBINAN[familia]! : SIN_FAMILIA;
}

/** Las fotos que la pieza ya tiene, sin repetir (para mostrarlas en la tarjeta). */
export function fotosDeLaPieza(estado: Estado): { ref: string; src: string }[] {
  const fotos = Object.keys(estado.lienzo.imagenes).map(Number).sort((a, b) => a - b).flatMap((n) => fotoDeSlide(estado, n) ?? []);
  return fotos.filter((f, i) => fotos.findIndex((o) => o.ref === f.ref) === i);
}

export function sinImagenes(guion: Guion): Guion {
  return {
    ...guion,
    escenas: guion.escenas.map((e) => {
      if (!("imagen" in e)) return e;
      const { imagen: _, ...resto } = e;
      return resto as typeof e;
    }),
  };
}
