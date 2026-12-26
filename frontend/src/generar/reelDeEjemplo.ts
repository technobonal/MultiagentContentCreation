/**
 * reelDeEjemplo.ts — PO1-c5 (c5-7a) · El Reel de muestra de la vista previa del formulario.
 *
 * Lógica pura (sin React): un guion corto y válido (portada, dato, frase, cierre) en el idioma y el estilo elegidos,
 * con la música pedida (sin pista elegida, la sugerida del estilo: la que pondría el Director). Es TEXTO DE EJEMPLO:
 * el panel lo dice siempre, vendemos fidelidad y la muestra no puede parecer contenido.
 */
import type { EfectoReel, Estilo, Guion, LugarEfecto } from "@video/guion";
import { conMusica, pistaElegida } from "../video/musica.ts";
import type { Idioma } from "./api.ts";

const TEXTOS: Record<Idioma, { portada: string; destacar: string; dato: string; frase: string; cierre: string }> = {
  es: {
    portada: "Tu documento, contado en un Reel",
    destacar: "un Reel",
    dato: "100 % de las escenas, verificadas contra la fuente",
    frase: "Cada dato sale de tu documento, con su cita",
    cierre: "Guárdalo para después",
  },
  "pt-BR": {
    portada: "Sua fonte, contada em um Reel",
    destacar: "um Reel",
    dato: "100 % das cenas, verificadas contra a fonte",
    frase: "Cada dado vem do seu documento, com a citação",
    cierre: "Salve para depois",
  },
};

/** `fotos` (c5-8f): la URL de la foto elegida para la portada y las escenas 2 y 3, en ese orden (null = sin foto). */
export function reelDeEjemplo(
  estilo: Estilo, idioma: Idioma, pista: string | null, atribucion: string, fotos: readonly (string | null)[] = [],
  efecto?: EfectoReel | "ninguno", // R2: la letra elegida para el título (sin valor o «ninguno», sin efecto)
  efectoEn?: readonly LugarEfecto[], // R2: dónde va (sin valor, en todos)
): Guion {
  const t = TEXTOS[idioma];
  const conFoto = <E extends object>(escena: E, i: number): E => {
    const src = fotos[i];
    return src ? { ...escena, imagen: { src, alt: "Tu foto" } } : escena;
  };
  const guion: Guion = {
    estilo,
    formato: "reel_9x16",
    marca: "Fidalia",
    ...(efecto && efecto !== "ninguno" ? { efecto, ...(efectoEn?.length ? { efecto_en: [...efectoEn] } : {}) } : {}),
    atribucion: atribucion.trim() ? `Fuente: ${atribucion.trim()}` : "Fuente: tu documento",
    escenas: [
      conFoto({ tipo: "portada" as const, texto: t.portada, destacar: t.destacar, segundos: 2 }, 0),
      conFoto({ tipo: "dato" as const, texto: t.dato, destacar: "100", numero: 100, unidad: "%", segundos: 2.5 }, 1),
      conFoto({ tipo: "frase" as const, texto: t.frase, segundos: 2.5 }, 2),
      { tipo: "cierre", texto: t.cierre, segundos: 2.5 },
    ],
  };
  // pista null = «que la elija el Director»: en la muestra suena la sugerida del estilo.
  return conMusica(guion, pistaElegida(pista ?? undefined, estilo));
}
