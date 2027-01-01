/**
 * reverificar.ts — Lógica pura para pedir que un slide se vuelva a verificar sin cerrar el run (A5).
 * Arma el cuerpo del POST a /api/runs/{id}/reverificar: «edicion» (con los campos que la persona cambió) o
 * «agente» (el corrector reescribe). El servidor vuelve a validar todo y emite los eventos nuevos por el SSE.
 */
import type { Estado } from "../timeline/types.ts";
import { camposDelSlide, camposModificados, textoActual } from "./aprobacion.ts";
import type { Borradores, Informe } from "./aprobacion.ts";

/** Cuerpo del POST para re-verificar un slide. */
export type CuerpoReverificar =
  | { readonly slide: number; readonly modo: "edicion"; readonly ediciones: readonly { slide: number; campo: string; texto: string }[] }
  | { readonly slide: number; readonly modo: "agente" }
  | { readonly slides: readonly number[]; readonly modo: "agente" };

/** Slides en rojo del semáforo, en orden. */
export function slidesEnRojo(informe: Informe): number[] {
  return informe.slides.filter((s) => s.color === "rojo").map((s) => s.slide).sort((x, y) => x - y);
}

/** Comienzo de los motivos del control del dibujo (los escribe `semaforo.py`). */
const PREFIJO_DIBUJO = "Dibujo (";

/**
 * ¿El slide está en rojo SOLO por cómo quedó dibujado (texto cortado, fuera del borde, sobre la foto)? El agente corrige
 * lo que dice el texto, no el dibujo: pedírselo gastaba una re-verificación sin cambiar nada (run_2f3d7730).
 */
export function soloDibujo(informe: Informe | null, slide: number): boolean {
  const fila = informe?.slides.find((s) => s.slide === slide);
  return fila?.color === "rojo" && fila.motivos.length > 0 && fila.motivos.every((m) => m.startsWith(PREFIJO_DIBUJO));
}

/**
 * «Corregir todos los rojos»: un solo pedido al agente con los slides en rojo que puede corregir (gasta UNA re-verificación).
 * Con menos de dos no hace falta: cada slide ya tiene su «Que lo corrija el agente».
 */
export function cuerpoTodosLosRojos(informe: Informe): CuerpoReverificar | null {
  const rojos = slidesEnRojo(informe).filter((n) => !soloDibujo(informe, n));
  return rojos.length >= 2 ? { slides: rojos, modo: "agente" } : null;
}

/** Resumen de «corregir todos los rojos»: cuántos de los slides pedidos quedaron en verde (sin género gramatical). */
export function resumenTodosLosRojos(pedidos: readonly number[], informe: Informe, varios = "slides"): string {
  const rojos = new Set(slidesEnRojo(informe));
  const verdes = pedidos.filter((s) => !rojos.has(s)).length;
  const cuenta = `${verdes} de ${pedidos.length} ${varios} en verde`;
  if (verdes === pedidos.length) return `Listo: ${cuenta}.`;
  return `${verdes === 0 ? "Siguen en rojo" : "Listo"}: ${cuenta}. Lo que sigue en rojo, ábrelo en su tarjeta para ver por qué.`;
}

/** Cuerpo de «edición»: solo los campos de ESE slide que la persona cambió (texto recortado). */
export function cuerpoEdicion(estado: Estado, borradores: Borradores, slide: number): CuerpoReverificar {
  const ediciones = camposModificados(estado, borradores, camposDelSlide(estado, slide))
    .map((c) => ({ slide: c.slide, campo: c.campo, texto: textoActual(borradores, c).trim() }));
  return { slide, modo: "edicion", ediciones };
}

/** Cuántos campos de ese slide cambió la persona (para habilitar «Verificar mi cambio»). */
export function cambiosDelSlide(estado: Estado, borradores: Borradores, slide: number): number {
  return camposModificados(estado, borradores, camposDelSlide(estado, slide)).length;
}

export type ResultadoReverificar =
  | { readonly ok: true }
  | { readonly ok: false; readonly motivos: readonly string[] };

/** ¿El error es por haber agotado las re-verificaciones del run? (el único motivo que las menciona). */
export function esTopeReverificacion(motivos: readonly string[]): boolean {
  return motivos.some((m) => /ya usaste las \d+ correcciones/i.test(m));
}

/** Motivos de un error del servidor: «motivos» (422/409) o «detail» (404); si no, un mensaje con el código. */
function motivosDeError(cuerpo: unknown, status: number): readonly string[] {
  if (typeof cuerpo === "object" && cuerpo !== null) {
    const { motivos, detail } = cuerpo as { motivos?: unknown; detail?: unknown };
    if (Array.isArray(motivos) && motivos.every((m) => typeof m === "string") && motivos.length > 0) {
      return motivos as string[];
    }
    if (typeof detail === "string") return [detail];
  }
  return [`El servidor respondió ${status}.`];
}

/**
 * Pide re-verificar un slide. Nunca lanza: devuelve ok o los motivos. Las verificaciones nuevas llegan por el SSE,
 * así que al salir bien no hay nada que leer aquí.
 */
export async function pedirReverificacion(
  runId: string,
  cuerpo: CuerpoReverificar,
  llamar: typeof fetch = fetch,
): Promise<ResultadoReverificar> {
  let respuesta: Response;
  try {
    respuesta = await llamar(`/api/runs/${encodeURIComponent(runId)}/reverificar`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cuerpo),
    });
  } catch {
    return { ok: false, motivos: ["No se pudo conectar con el servidor."] };
  }
  if (respuesta.ok) return { ok: true };
  let json: unknown = null;
  try {
    json = await respuesta.json();
  } catch {
    // Sin cuerpo JSON: se usa el código de estado.
  }
  return { ok: false, motivos: motivosDeError(json, respuesta.status) };
}

/** Lo que había en el slide al pedir la re-verificación: con eso se cuenta qué cambió el agente. */
export interface Pendiente {
  readonly slide: number;
  readonly modo: "edicion" | "agente";
  readonly antes: Readonly<Record<string, string>>;
}

/** Textos actuales de un slide, por campo. */
export function textosDelSlide(estado: Estado, slide: number): Readonly<Record<string, string>> {
  return { ...(estado.lienzo.textos[slide] ?? {}) };
}

export interface CambioCampo {
  readonly campo: string;
  readonly antes: string;
  readonly despues: string;
}

/** Resultado visible de una re-verificación: qué cambió, cómo quedó el slide y por qué sigue en rojo. */
export interface ResultadoRevision {
  readonly modo: "edicion" | "agente";
  readonly verde: boolean;
  readonly cambios: readonly CambioCampo[];
  readonly motivos: readonly string[];
}

/** Arma el resultado con los textos de antes, los de ahora y el semáforo ya recalculado. */
export function resultadoRevision(pendiente: Pendiente, estado: Estado, informe: Informe): ResultadoRevision {
  const ahora = textosDelSlide(estado, pendiente.slide);
  const cambios = Object.keys({ ...pendiente.antes, ...ahora })
    .filter((campo) => (pendiente.antes[campo] ?? "") !== (ahora[campo] ?? ""))
    .map((campo) => ({ campo, antes: pendiente.antes[campo] ?? "", despues: ahora[campo] ?? "" }));
  const fila = informe.slides.find((s) => s.slide === pendiente.slide);
  return { modo: pendiente.modo, verde: fila?.color !== "rojo", cambios, motivos: fila?.motivos ?? [] };
}

/** Titular del resultado, en una frase: qué hizo el agente (o tu edición) y cómo quedó. */
export function titularResultado(r: ResultadoRevision): string {
  const n = r.cambios.length;
  const reescribio = `reescribió ${n} campo${n === 1 ? "" : "s"}`;
  if (r.modo === "edicion") {
    return r.verde ? "Tu edición quedó verificada: el slide está en verde." : "El revisor verificó tu edición, pero el slide sigue en rojo.";
  }
  if (r.verde) return n > 0 ? `Listo: el agente ${reescribio} y el slide quedó en verde.` : "Listo: el revisor volvió a verificar y el slide quedó en verde.";
  if (n === 0) return "El agente no encontró nada que pudiera corregir: el slide sigue en rojo.";
  return `El agente ${reescribio}, pero el slide sigue en rojo.`;
}
