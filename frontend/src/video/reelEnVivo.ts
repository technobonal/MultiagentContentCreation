/**
 * reelEnVivo.ts — PO1-c5 (c5-6a) · Con «Reel» solo, el Reel se arma en vivo mientras los agentes escriben.
 *
 * Lógica pura (sin React): el guion a medio armar sale de los textos que ya llegaron (el mismo `guionDesdeEstado`
 * del estudio de video, con el estilo que pidió la persona), y el globo de la mesa dice qué hace el equipo ahora.
 */
import type { Estilo, Guion } from "@video/guion";
import type { Estado } from "../timeline/types.ts";
import { ultimoEvento } from "../lienzo/fase.ts";
import type { AccionEnMesa } from "./director.ts";
import { conLetra, guionDesdeEstado } from "./guionDesdeEstado.ts";

const ESTILO_POR_DEFECTO: Estilo = "tipografia_cinetica";

export function estiloDelReel(estado: Estado): Estilo {
  return estado.run?.reel_estilo ?? ESTILO_POR_DEFECTO;
}

/** El Reel como va: las escenas que ya tienen texto (sin escenas, un guion vacío para la mesa). */
export function reelArmandose(estado: Estado): Guion {
  const estilo = estiloDelReel(estado);
  const guion = guionDesdeEstado(estado, estilo);
  if (guion) return conLetra(guion, estado); // la letra elegida, igual que en el MP4
  const fuente = estado.run?.fuente.atribucion;
  return { estilo, formato: "reel_9x16", marca: "Fidalia", atribucion: fuente ? `Fuente: ${fuente}` : "", escenas: [] };
}

/** ¿Ya está entero para verlo y aprobarlo? (el equipo terminó y pidió la aprobación). */
export function reelParaAprobar(estado: Estado): boolean {
  return estado.revision !== null;
}

/** Qué hace el equipo ahora, dicho en la mesa del Reel (null = nada que decir). */
export function accionReel(estado: Estado): AccionEnMesa | null {
  const ultimo = ultimoEvento(estado);
  if (ultimo === null || estado.final) return null;
  switch (ultimo.tipo) {
    case "run_iniciada":
    case "fuente_indexada":
      return { herramienta: "retencion", gesto: "pensar", texto: "Leyendo la fuente…" };
    case "brief_emitido":
    case "plantilla_elegida":
    case "nota_director": // c5-8a: el Director del Reel anota sus roles
      return { herramienta: "retencion", gesto: "pensar", texto: "Planificando el Reel…" };
    case "texto_propuesto":
    case "escribir_texto":
      return { herramienta: "guion", gesto: "escribir", texto: "Escribiendo las escenas…" };
    case "colocar_fondo":
    case "colocar_imagen":
    case "critica_visual":
      return { herramienta: "motion", gesto: "pintar", texto: "Armando las escenas…" };
    case "verificacion_fidelidad":
    case "hallazgo_abierto":
      return { herramienta: "plataforma", gesto: "revisar", texto: "Verificando cada dato contra la fuente…" };
    case "corregir":
    case "hallazgo_corregido":
      return { herramienta: "guion", gesto: "escribir", texto: "Corrigiendo una escena…" };
    case "aprobacion_solicitada":
      return { herramienta: "ritmo", gesto: "aprobar", texto: "¡Listo! Miralo y aprobalo" };
    default:
      return { herramienta: "guion", gesto: "escribir", texto: "Trabajando en tu Reel…" };
  }
}
