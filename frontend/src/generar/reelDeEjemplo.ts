/**
 * reelDeEjemplo.ts — PO1-c5 (c5-7a) · El Reel de muestra de la vista previa del formulario.
 *
 * Lógica pura (sin React): un guion corto y válido (portada, dato, frase, cierre) en el idioma y el estilo elegidos,
 * con la música pedida (sin pista elegida, la sugerida del estilo: la que pondría el Director). Es TEXTO DE EJEMPLO:
 * el panel lo dice siempre, vendemos fidelidad y la muestra no puede parecer contenido.
 */
import type { Estilo, Guion } from "@video/guion";
import { conMusica, pistaElegida } from "../video/musica.ts";
import type { Idioma } from "./api.ts";

const TEXTOS: Record<Idioma, { portada: string; destacar: string; dato: string; frase: string; cierre: string }> = {
  es: {
    portada: "Tu fuente, contada en un Reel",
    destacar: "un Reel",
    dato: "100 % de las escenas, verificadas contra la fuente",
    frase: "Cada dato sale de tu documento, con su cita",
    cierre: "Guardalo para después",
  },
  "pt-BR": {
    portada: "Sua fonte, contada em um Reel",
    destacar: "um Reel",
    dato: "100 % das cenas, verificadas contra a fonte",
    frase: "Cada dado vem do seu documento, com a citação",
    cierre: "Salve para depois",
  },
};

export function reelDeEjemplo(estilo: Estilo, idioma: Idioma, pista: string | null, atribucion: string): Guion {
  const t = TEXTOS[idioma];
  const guion: Guion = {
    estilo,
    formato: "reel_9x16",
    marca: "Fidalia",
    atribucion: atribucion.trim() ? `Fuente: ${atribucion.trim()}` : "Fuente: tu documento",
    escenas: [
      { tipo: "portada", texto: t.portada, destacar: t.destacar, segundos: 2 },
      { tipo: "dato", texto: t.dato, destacar: "100", numero: 100, unidad: "%", segundos: 2.5 },
      { tipo: "frase", texto: t.frase, segundos: 2.5 },
      { tipo: "cierre", texto: t.cierre, segundos: 2.5 },
    ],
  };
  // pista null = «que la elija el Director»: en la muestra suena la sugerida del estilo.
  return conMusica(guion, pistaElegida(pista ?? undefined, estilo));
}
