// guionDesdeEstado.ts — RM1-b · Arma el guion de escenas del video a partir del carrusel, por CÓDIGO.
//
// No llama a un LLM: toma los textos FINALES del lienzo (los que verificó el revisor y los que editó la persona) y los
// reparte en escenas. Así el video no puede decir nada que el carrusel no diga. En RM1-d el Director de video va a
// escribir un guion mejor; esta función queda como respaldo («Automático» sin costo).
//   · Portada: el título del primer slide; se destaca lo que va después de «:» (o las dos últimas palabras).
//   · Desarrollo: un slide por escena. Si su texto trae un número, es una escena «dato» (el número cuenta hacia
//     arriba); si no, una «frase».
//   · Cierre: el CTA del slide que lo tiene, o una frase fija si no hay.

import type { Escena, Estilo, Guion } from "@video/guion";
import type { Estado } from "../timeline/types.ts";

const MAX_ESCENAS_DESARROLLO = 5;
const CIERRE_POR_DEFECTO = "Guardalo para después";

// Número con unidad opcional: «15 minutos», «45 min», «30 %», «3 veces».
// La unidad tiene que ser palabra entera: en «15 hace» la «h» no es «horas».
const NUMERO = /(\d+(?:[.,]\d+)?)\s*(%|por ciento|minutos?|min|horas?|h|días?|semanas?|meses|mes|años?|segundos?|veces)?(?![a-záéíóúñ])/i;

const UNIDADES: Record<string, string> = {
  "%": "%",
  "por ciento": "%",
  minuto: "min",
  minutos: "min",
  min: "min",
  hora: "h",
  horas: "h",
  h: "h",
  segundo: "s",
  segundos: "s",
};

function limpio(texto: string | undefined): string {
  return (texto ?? "").replace(/\s+/g, " ").trim();
}

/** Lo que se destaca de un título: lo que sigue a «:» si lo hay; si no, las dos últimas palabras. */
export function destacarDeTitulo(titulo: string): string {
  const dosPuntos = titulo.indexOf(":");
  if (dosPuntos >= 0 && titulo.slice(dosPuntos + 1).trim() !== "") return titulo.slice(dosPuntos + 1).trim();
  return titulo.split(" ").slice(-2).join(" ");
}

/** Segundos de una escena según cuántas palabras hay que leer (entre 3 y 5,5). */
export function segundosParaLeer(texto: string, base = 2.6): number {
  const palabras = texto.split(" ").filter(Boolean).length;
  return Math.round(Math.min(5.5, Math.max(3, base + palabras * 0.12)) * 2) / 2;
}

/** Una escena de desarrollo: «dato» si el texto trae un número, «frase» si no. */
export function escenaDeTexto(texto: string): Escena {
  const m = NUMERO.exec(texto);
  if (m && m[1] !== undefined) {
    const numero = Number(m[1].replace(",", "."));
    const palabraUnidad = (m[2] ?? "").toLowerCase();
    return {
      tipo: "dato",
      texto,
      destacar: m[0].trim(),
      numero,
      unidad: UNIDADES[palabraUnidad] ?? palabraUnidad,
      segundos: segundosParaLeer(texto, 3),
    };
  }
  return { tipo: "frase", texto, destacar: destacarDeTitulo(texto), segundos: segundosParaLeer(texto) };
}

export function guionDesdeEstado(estado: Estado, estilo: Estilo, marca = "Fidalia"): Guion | null {
  const textos = estado.lienzo.textos;
  const numeros = Object.keys(textos)
    .map(Number)
    .sort((a, b) => a - b);
  const primero = numeros[0];
  if (primero === undefined) return null;

  const portada = limpio(textos[primero]?.titulo) || limpio(textos[primero]?.subtitulo);
  if (portada === "") return null;

  const cierre = numeros.find((n) => limpio(textos[n]?.cta) !== "");
  const desarrollo = numeros
    .filter((n) => n !== primero && n !== cierre)
    // El cuerpo cuenta el dato; si el slide no tiene cuerpo, alcanza con su título.
    .map((n) => limpio(textos[n]?.cuerpo) || limpio(textos[n]?.titulo))
    .filter((t, i, todos) => t !== "" && t !== portada && todos.indexOf(t) === i)
    .slice(0, MAX_ESCENAS_DESARROLLO);

  const textoCierre = cierre !== undefined ? limpio(textos[cierre]?.cta) : CIERRE_POR_DEFECTO;
  const atribucion = limpio(estado.run?.fuente.atribucion);

  return {
    estilo,
    formato: "reel_9x16",
    marca,
    atribucion: atribucion ? `Fuente: ${atribucion}` : "",
    escenas: [
      { tipo: "portada", texto: portada, destacar: destacarDeTitulo(portada), segundos: segundosParaLeer(portada, 2.8) },
      ...desarrollo.map(escenaDeTexto),
      { tipo: "cierre", texto: textoCierre, segundos: 3 },
    ],
  };
}
