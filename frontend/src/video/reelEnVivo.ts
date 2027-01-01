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
import { finDeEscritura } from "./laser.ts";
import { conFirma, conLetra, guionDesdeEstado } from "./guionDesdeEstado.ts";
import { conMusica, pistaElegida } from "./musica.ts";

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
  return conFirma({ estilo, formato: "reel_9x16", marca: "Fidalia", atribucion: fuente ? `Fuente: ${fuente}` : "", escenas: [] }, estado);
}

/** RV8 · El Reel aprobado, listo para dejarlo puesto: el mismo que se vio, con su música (la pedida o la del diseño). */
export function reelAprobado(estado: Estado): Guion {
  const reel = reelArmandose(estado);
  return conMusica(reel, pistaElegida(estado.run?.reel_pista, reel.estilo));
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
      return { herramienta: "retencion", gesto: "pensar", texto: "Leyendo tu documento…" };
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
      return { herramienta: "ritmo", gesto: "aprobar", texto: "¡Listo! Míralo y apruébalo" };
    default:
      return { herramienta: "guion", gesto: "escribir", texto: "Trabajando en tu Reel…" };
  }
}

// RV1 (2026-12-25, pedido de Frank): el servidor escribe y verifica las escenas en ~2 s (run_07b9ac4b: 1,8 s) y el Reel
// aparecía ya listo. La pantalla cuenta la construcción a ritmo humano: una escena por paso y, al final, el estreno.
export const PASO_ESCENA_MS = 2600;
export const PRIMER_PASO_MS = 900;
// Con foto, el láser imprime antes de escribir; con sello, la cita aparece al final: las dos piden tiempo de lectura.
const LECTURA_MS = 800;
const LECTURA_SELLO_MS = 1700;

/** Cuánto se queda en la mesa la escena `n` (desde 1): escribirla entera y poder leerla (y leer su sello). */
export function pasoDeEscena(reel: Guion, n: number, conSello: boolean): number {
  const escena = reel.escenas[n - 1];
  const hayFoto = escena !== undefined && "imagen" in escena && Boolean(escena.imagen);
  return Math.max(PASO_ESCENA_MS, finDeEscritura(hayFoto) + (conSello ? LECTURA_SELLO_MS : hayFoto ? LECTURA_MS : 0));
}

/** Pasos de la función: uno por escena y uno más para el estreno (el Reel entero en el reproductor). */
export const pasosDelReel = (total: number): number => total + 1;

/** Cuánto esperar antes del paso siguiente (null = ya no hay que avanzar: falta material o llegó el estreno). */
export function esperaHastaElPaso(mostradas: number, total: number, completo: boolean, paso = PASO_ESCENA_MS): number | null {
  if (mostradas >= pasosDelReel(total)) return null;
  if (mostradas >= total && !completo) return null; // el equipo sigue: la mesa espera la escena que falta
  return mostradas === 0 ? PRIMER_PASO_MS : paso;
}

/** La escena que se ve en ese cuadro del Reel (desde 0), según el cuadro en que llega cada una. */
export function escenaEnCuadro(llegadas: readonly number[], cuadro: number): number {
  return Math.max(0, llegadas.findLastIndex((desde) => cuadro >= desde));
}

/** El Reel con solo las escenas que ya pasaron por la mesa. */
export function reelHasta(reel: Guion, mostradas: number): Guion {
  return { ...reel, escenas: reel.escenas.slice(0, Math.min(mostradas, reel.escenas.length)) };
}

/** Qué dice el globo mientras la mesa va más atrás que el equipo (null = lo que hace el equipo de verdad). */
export function accionDelPaso(mostradas: number, total: number, completo: boolean): AccionEnMesa | null {
  if (!completo || total === 0) return null;
  if (mostradas < total) {
    return { herramienta: "motion", gesto: "pintar", texto: `Armando la escena ${mostradas + 1} de ${total}…` };
  }
  return { herramienta: "plataforma", gesto: "revisar", texto: "Cada dato, verificado contra la fuente. ¡Ya se estrena!" };
}

// RV2 · Lo que nos diferencia, a la vista: cada escena con dato muestra su sello y un pedacito de la cita de la fuente.
const LARGO_CITA = 70;

/** El título del sello, en el idioma que eligió la persona para su Reel. */
export const tituloDelSello = (estado: Estado): string =>
  estado.run?.idioma_salida.startsWith("pt") ? "Verificado na fonte" : "Verificado en la fuente";

const plano = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/**
 * ¿La afirmación verificada es de esta escena? Con «Reel» solo, slide = escena (RV8: mientras esa escena diga lo de su slide;
 * el Director puede armarlo de nuevo en otro orden). RV3i: en el Reel de un póster o un
 * carrusel no coinciden (el póster entero es el slide 1), así que decide el texto; sin parecido, no hay sello.
 */
function esDeLaEscena(estado: Estado, afirmacion: { slide: number | null; afirmacion: string }, n: number, escena: string | undefined): boolean {
  const enSuLugar = () => Object.values(estado.lienzo.textos[n] ?? {}).some((t) => plano(t ?? "") === plano(escena ?? ""));
  if (escena === undefined || (estado.run?.reel === "principal" && enSuLugar())) return afirmacion.slide === n;
  const [a, e] = [plano(afirmacion.afirmacion), plano(escena)];
  return a !== "" && e !== "" && (` ${a} `.includes(` ${e} `) || ` ${e} `.includes(` ${a} `));
}

/** La cita (recortada y en el idioma de salida si hay traducción) que respalda la escena `n`, o null si la escena no tiene una verificación respaldada. */
export function citaDeEscena(estado: Estado, n: number, escena?: string): string | null {
  for (const { actual } of Object.values(estado.ledger)) {
    if (!esDeLaEscena(estado, actual, n, escena) || actual.veredicto !== "respaldada" || !actual.cita) continue;
    const cita = (actual.cita_traducida ?? actual.cita.fragmento).replace(/\s+/g, " ").trim();
    return cita.length > LARGO_CITA ? `${cita.slice(0, LARGO_CITA - 1).trimEnd()}…` : cita;
  }
  return null;
}

/** Números de escena (desde 1) que ya pasaron por la mesa y tienen su sello. */
export function escenasVerificadas(estado: Estado, mostradas: number, reel?: Guion): ReadonlySet<number> {
  const n = new Set<number>();
  for (let i = 1; i <= mostradas; i++) if (citaDeEscena(estado, i, reel?.escenas[i - 1]?.texto)) n.add(i);
  return n;
}
