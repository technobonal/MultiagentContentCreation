// reglasGuion.ts — RM1-b · Reglas cruzadas del guion de video que JSON Schema no expresa.
// Son las MISMAS que reglas_guion de contracts/validate.py; un test recorre contracts/video/examples con las dos
// para que no se separen. El esquema valida la forma; esto, el sentido.

import { CUADROS_TRANSICION, FPS, type Guion } from "@video/guion";
import { pistaPorId } from "@video/sonido/biblioteca";

export const MAX_SEGUNDOS_VIDEO = 60;

/** Formas en que un número puede aparecer escrito: 15 → ["15"]; 2.5 → ["2.5", "2,5"]. */
export function numeroEscrito(numero: number): string[] {
  if (Number.isInteger(numero)) return [String(numero)];
  const texto = String(numero);
  return [texto, texto.replace(".", ",")];
}

const escaparRegex = (texto: string) => texto.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function reglasGuion(guion: Guion): string[] {
  const errores: string[] = [];
  const { escenas } = guion;
  const tipos = escenas.map((e) => e.tipo);
  const cuantos = (tipo: string) => tipos.filter((t) => t === tipo).length;
  if (tipos[0] !== "portada" || cuantos("portada") !== 1) errores.push("la primera escena debe ser la única portada");
  if (tipos.at(-1) !== "cierre" || cuantos("cierre") !== 1) errores.push("la última escena debe ser el único cierre");
  escenas.forEach((e, i) => {
    const destacar = "destacar" in e ? e.destacar : undefined;
    if (destacar !== undefined && !e.texto.includes(destacar)) {
      errores.push(`escena ${i + 1}: 'destacar' no es subcadena literal del texto`);
    }
    if (
      e.tipo === "dato" &&
      !numeroEscrito(e.numero).some((forma) => new RegExp(`(?<!\\d)${escaparRegex(forma)}(?!\\d)`).test(e.texto))
    ) {
      errores.push(`escena ${i + 1}: el número ${e.numero} no aparece en el texto`);
    }
  });
  const segundos = escenas.reduce((s, e) => s + e.segundos, 0) - (CUADROS_TRANSICION * (escenas.length - 1)) / FPS;
  if (segundos > MAX_SEGUNDOS_VIDEO) {
    errores.push(`el video dura ${segundos.toFixed(1)} s y el máximo es ${MAX_SEGUNDOS_VIDEO} s`);
  }
  const pista = guion.musica?.pista;
  if (pista !== undefined && !pistaPorId(pista)) errores.push(`la pista «${pista}» no está en la biblioteca de sonido`);
  return errores;
}
