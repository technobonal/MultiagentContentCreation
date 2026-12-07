// textoPublicar.ts — P1+ · El texto para acompañar la publicación (título y descripción), armado por CÓDIGO.
//
// No llama a un LLM: reordena los textos FINALES del carrusel, que ya verificó el revisor contra la fuente (y los que
// la persona editó), y agrega frases fijas por idioma. Así la descripción no puede decir nada que el carrusel no diga.
// Estructura: gancho (título y subtítulo del slide 1) · un punto por slide de desarrollo (su título) · el CTA del
// cierre · invitación a deslizar · fuente y licencia. LinkedIn además pide un título para el documento.

import type { Estado, Idioma } from "../timeline/types.ts";

export type Red = "instagram" | "linkedin";

export interface TextoPublicar {
  readonly titulo: string | null; // solo LinkedIn (título del documento)
  readonly descripcion: string;
}

const FRASES: Record<Idioma, { deslizar: string; fuente: string }> = {
  es: { deslizar: "👉 Desliza para ver el carrusel completo.", fuente: "Fuente" },
  "pt-BR": { deslizar: "👉 Deslize para ver o carrossel completo.", fuente: "Fonte" },
};

// Topes de cada red (2026): Instagram, 2.200 caracteres de descripción; LinkedIn, 3.000 y el título del documento,
// que se ve entero hasta unos 100.
const TOPE_DESCRIPCION: Record<Red, number> = { instagram: 2200, linkedin: 3000 };
const TOPE_TITULO = 100;

function recortar(texto: string, tope: number): string {
  return texto.length <= tope ? texto : `${texto.slice(0, tope - 1).trimEnd()}…`;
}

function minuscula(texto: string): string {
  return texto.toLocaleLowerCase().replace(/[^\p{L}\p{N} ]/gu, "");
}

function limpio(texto: string | undefined): string {
  return (texto ?? "").replace(/\s+/g, " ").trim();
}

export function textoParaPublicar(estado: Estado, red: Red): TextoPublicar {
  const idioma: Idioma = estado.run?.idioma_salida ?? "es";
  const frases = FRASES[idioma] ?? FRASES.es;
  const textos = estado.lienzo.textos;
  const numeros = Object.keys(textos)
    .map(Number)
    .sort((a, b) => a - b);

  const portada = textos[numeros[0] ?? 1] ?? {};
  const gancho = limpio(portada.titulo);
  const subtitulo = limpio(portada.subtitulo);
  // Desarrollo: los slides con título entre la portada y el cierre (el que trae el CTA).
  const cierre = numeros.find((n) => limpio(textos[n]?.cta) !== "");
  const puntos = numeros
    .filter((n) => n !== numeros[0] && n !== cierre)
    .map((n) => limpio(textos[n]?.titulo))
    .filter((t, i, todos) => t !== "" && t !== gancho && todos.indexOf(t) === i)
    // Un punto que ya está dentro de otro («El ruido se desvanece» y «El ruido se desvanece, queda tu espacio») sobra.
    .filter((t, _i, todos) => !todos.some((otro) => otro !== t && minuscula(otro).includes(minuscula(t))));
  const cta = cierre !== undefined ? limpio(textos[cierre]?.cta) : "";

  const fuente = estado.run?.fuente;
  const credito = fuente ? `${frases.fuente}: ${limpio(fuente.atribucion)} (${limpio(fuente.licencia)}).` : "";

  const bloques = [
    [gancho, subtitulo].filter(Boolean).join("\n"),
    puntos.map((p) => `→ ${p}`).join("\n"),
    [cta, frases.deslizar].filter(Boolean).join("\n"),
    credito,
  ].filter(Boolean);

  return {
    titulo: red === "linkedin" && gancho ? recortar(gancho, TOPE_TITULO) : null,
    descripcion: recortar(bloques.join("\n\n"), TOPE_DESCRIPCION[red]),
  };
}
