/**
 * espera.ts — Lógica pura del aviso «esperando al servidor», sin React.
 * Mientras un run en vivo sigue abierto y no llegan eventos, el lienzo parece congelado (por ejemplo cuando Groq
 * no tiene cupo y el limitador duerme). El aviso aparece tras unos segundos de silencio y no afirma la causa.
 */
import type { Estado } from "../timeline/types.ts";
import { esperaAprobacion } from "./aprobacion.ts";
import { ultimoEvento } from "./fase.ts";

/** Segundos sin eventos a partir de los cuales se muestra el aviso. */
export const SILENCIO_MIN_SEG = 4;

/** True si el silencio es una espera del servidor: el run empezó, no terminó y no espera a una persona. */
export function puedeEstarEsperando(estado: Estado): boolean {
  return estado.ultimoSeq > 0 && estado.final === null && !esperaAprobacion(estado);
}

/**
 * Agente que de verdad trabaja durante un silencio largo, si se puede saber; null si no.
 * El director de arte es código y termina en ~0 s: si lo último que se vio es suyo y hay silencio, el que trabaja
 * es el revisor (que suele estar esperando cupo de Groq). Sin esto el lienzo dejaba al director «Diseñando…».
 */
export function agenteEnSilencio(estado: Estado): string | null {
  if (!puedeEstarEsperando(estado)) return null;
  return ultimoEvento(estado)?.agente === "director_arte" ? "revisor" : null;
}

/** Texto del aviso, o null mientras el silencio es normal. Con `agente` nombra quién espera. */
export function textoEspera(segundosSinEventos: number, agente: string | null = null): string | null {
  if (segundosSinEventos < SILENCIO_MIN_SEG) return null;
  const seg = Math.floor(segundosSinEventos);
  if (agente === "revisor") return `Revisor verificando… ${seg} s (esperando cupo del modelo).`;
  return `Esperando al servidor… ${seg} s sin eventos (puede ser espera de cupo del modelo).`;
}

/**
 * SD3a · Texto del aviso de fila: con `posicion` ≥ 1 el run espera turno detrás de otros carruseles.
 * 0 (ya genera) o null (no compite por turno) no muestran nada.
 */
export function textoFila(posicion: number | null): string | null {
  if (posicion === null || posicion < 1) return null;
  // 1 = el próximo en arrancar (los turnos están ocupados generando); N = hay N-1 esperando delante.
  const delante = posicion === 1 ? "Sos el próximo" : `Hay ${posicion - 1} ${posicion === 2 ? "carrusel" : "carruseles"} esperando antes`;
  return `Estás ${posicion}.º en la fila. ${delante}: arranca solo apenas se libere un lugar.`;
}
