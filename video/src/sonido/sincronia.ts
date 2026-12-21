// S3 · El video se acomoda a la música (no al revés): cada escena nueva termina de entrar justo en un compás.
//
// Sin música: cada escena dura lo que dice el guion (como siempre).
// Con música: la pista suena desde su primer compás (cuadro 0 = «uno»), y la llegada de cada escena (el final de su
// transición) y el final del video se mueven al compás más cercano a lo que pedía el guion, sin dejar ninguna escena
// con menos de MIN_SEGUNDOS a la vista. Es código determinista: el reproductor y el MP4 usan el mismo plan.
import type { Escena, Guion } from "../guion";
import { CUADROS_TRANSICION as T, FPS, ventanaDePalabras } from "../medidas";
import { pistaPorId, type Pista } from "./biblioteca";
import { ESPERA_MAX } from "./pulso";

// c5-8b: 1,5 s (antes 2), el mismo mínimo que el contrato del guion: ritmo rápido.
export const MIN_SEGUNDOS = 1.5;
export const MAX_SEGUNDOS = 60;
// Si el compás dura más que esto, la grilla pasa a medio compás para no estirar de más. c5-8b: 1,5 s (antes 3):
// con casi todas las pistas los cortes caen cada medio compás (golpes 1 y 3), que es lo que pide un Reel rápido.
const COMPAS_MAX_SEG = 1.5;

export type PlanVideo = {
  cuadros: number[]; // duración de cada escena (con el solape de la transición, como pide TransitionSeries)
  inicios: number[]; // cuadro en que empieza cada escena
  llegadas: number[]; // cuadro en que cada escena termina de entrar (la 1.ª: 0)
  total: number;
  pista?: Pista;
  inicioMusica: number; // cuadro de la pista que suena en el cuadro 0 del video
  golpes: number[]; // cuadros del video donde cae cada golpe (vacío sin música)
};

const segAcuadro = (s: number) => Math.round(s * FPS);

/**
 * Lo mínimo que una escena tiene que estar a la vista para que TODAS sus palabras terminen de entrar y se lean
 * (casos run_69c410a8 y run_f07d1538). Peor caso: espera del primer golpe (8 + 15 cuadros; en un dato las palabras
 * esperan a que termine la cuenta: 26 + 15), la ventana de entrada y 12 de asentarse; después, 0,7 s para leer.
 */
export function cuadrosMinimos(texto: string, tipo?: Escena["tipo"]): number {
  const palabras = texto.split(/\s+/).filter(Boolean).length;
  const entrada = (tipo === "dato" ? 26 : 8) + ESPERA_MAX + ventanaDePalabras(palabras) + 12;
  return Math.max(segAcuadro(MIN_SEGUNDOS), entrada + segAcuadro(0.7));
}

/**
 * El mínimo entre una llegada y la siguiente. La 1.ª escena suma T: no tiene transición de entrada donde ir
 * adelantando el texto, y la de salida le tapa los últimos T cuadros.
 */
const minimoDeEscena = (e: Escena, i: number): number => cuadrosMinimos(e.texto, e.tipo) + (i === 0 ? T : 0);

/** La grilla donde pueden caer los cortes: compases (o medios compases si la pista es lenta), en cuadros del video. */
export function grillaDeCortes(pista: Pista, inicioMusica: number): number[] {
  const primero = pista.compases[0] ?? 0;
  const compas = pista.compases.length > 1 ? ((pista.compases.at(-1) ?? primero) - primero) / (pista.compases.length - 1) : 2;
  // Compás, medio compás o, si la pista es muy lenta, cada golpe: así el Reel no se estira esperando el corte.
  const paso = [4, 2].find((p) => (compas * p) / 4 <= COMPAS_MAX_SEG) ?? 1;
  const desde = Math.max(0, pista.golpes.indexOf(primero));
  return pista.golpes.filter((_, i) => i >= desde && (i - desde) % paso === 0).map((s) => segAcuadro(s) - inicioMusica);
}

function cercano(grilla: number[], deseado: number, minimo: number): number | undefined {
  const validos = grilla.filter((g) => g >= minimo);
  if (validos.length === 0) return undefined;
  return validos.reduce((mejor, g) => (Math.abs(g - deseado) < Math.abs(mejor - deseado) ? g : mejor));
}

export function planSinMusica(guion: Guion): PlanVideo {
  // La escena 2 en adelante está a la vista desde que termina su transición: el mínimo suma esos T cuadros.
  const cuadros = guion.escenas.map((e, i) => Math.max(segAcuadro(e.segundos), minimoDeEscena(e, i) + (i > 0 ? T : 0)));
  const inicios = cuadros.map((_, i) => cuadros.slice(0, i).reduce((s, c) => s + c, 0) - i * T);
  const total = cuadros.reduce((s, c) => s + c, 0) - T * Math.max(0, cuadros.length - 1);
  return { cuadros, inicios, llegadas: inicios.map((s, i) => (i === 0 ? 0 : s + T)), total, inicioMusica: 0, golpes: [] };
}

export function sincronizar(guion: Guion, pista: Pista): PlanVideo {
  const base = planSinMusica(guion);
  const inicioMusica = segAcuadro(pista.compases[0] ?? 0);
  const grilla = grillaDeCortes(pista, inicioMusica);
  // Cada escena queda a la vista al menos lo que necesitan sus palabras (antes: 1,5 s fijos para todas).
  const minimos = guion.escenas.map(minimoDeEscena);
  const tope = Math.min(segAcuadro(MAX_SEGUNDOS), segAcuadro(pista.duracion) - inicioMusica);
  // Llegadas: la 1.ª escena ya está en el cuadro 0; las demás van al compás más cercano a lo pedido.
  const llegadas = [0];
  for (const [i, deseada] of base.llegadas.slice(1).entries()) {
    const elegida = cercano(grilla, deseada, llegadas.at(-1)! + minimos[i]!);
    if (elegida === undefined || elegida > tope - minimos[i + 1]!) return base; // la pista no alcanza: mejor sin sincronía
    llegadas.push(elegida);
  }
  const finMinimo = llegadas.at(-1)! + minimos.at(-1)!;
  // Si ningún compás alcanza, el final igual respeta el mínimo de la última escena (aunque no caiga en un golpe).
  const fin = cercano(grilla.filter((g) => g <= tope), base.total, finMinimo) ?? Math.max(base.total, finMinimo);
  // De llegadas a duraciones: cada escena empieza T cuadros antes de llegar (la transición se solapa).
  const inicios = llegadas.map((l, i) => (i === 0 ? 0 : l - T));
  const cuadros = inicios.map((s, i) => (i + 1 < inicios.length ? (inicios[i + 1] ?? fin) + T : fin) - s);
  const golpes = pista.golpes.map((s) => segAcuadro(s) - inicioMusica).filter((c) => c >= 0 && c <= fin);
  return { cuadros, inicios, llegadas, total: fin, pista, inicioMusica, golpes };
}

export function planDeVideo(guion: Guion): PlanVideo {
  const pista = pistaPorId(guion.musica?.pista);
  return pista ? sincronizar(guion, pista) : planSinMusica(guion);
}
