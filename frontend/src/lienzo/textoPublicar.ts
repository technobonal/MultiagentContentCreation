// textoPublicar.ts — P1+ · El texto para acompañar la publicación (título y descripción), armado por CÓDIGO.
//
// No llama a un LLM: reordena los textos FINALES del carrusel, que ya verificó el revisor contra la fuente (y los que
// la persona editó), y agrega frases fijas por idioma. Así la descripción no puede decir nada que el carrusel no diga.
// Estructura: gancho (título y subtítulo del slide 1) · un punto por slide de desarrollo (su título) · el CTA del
// cierre · invitación a deslizar · fuente y licencia. LinkedIn además pide un título para el documento.
// PO1-c4: el póster es UNA imagen: sin «deslizá» ni título de documento; lleva título y bajada, los datos (cuándo,
// dónde, quién, oferta), el CTA con el enlace del QR y la fuente.
// c5-8d-1: el Reel solo es un VIDEO: sin «deslizá» ni título de documento; gancho (portada), un punto por escena del
// medio (su texto va en `cuerpo`, no en `titulo`), el CTA del cierre, «▶ Miralo hasta el final» y la fuente.

import type { Estado, Idioma } from "../timeline/types.ts";
import { unirCampos } from "./moldes.ts";
import { esPoster, piezaVisible } from "./fase.ts";
import { licenciaPublica } from "./licencia.ts";

export type Red = "instagram" | "linkedin" | "tiktok" | "youtube";

export interface TextoPublicar {
  readonly titulo: string | null; // LinkedIn (título del documento) y YouTube Shorts (título del video)
  readonly descripcion: string;
}

const FRASES: Record<Idioma, { deslizar: string; mirar: string; fuente: string }> = {
  es: { deslizar: "👉 Desliza para ver el carrusel completo.", mirar: "▶ Míralo hasta el final.", fuente: "Fuente" },
  "pt-BR": { deslizar: "👉 Deslize para ver o carrossel completo.", mirar: "▶ Assista até o final.", fuente: "Fonte" },
};

// Topes de cada red (2026): Instagram, 2.200 caracteres de descripción; LinkedIn, 3.000 y el título del documento,
// que se ve entero hasta unos 100.
const TOPE_DESCRIPCION: Record<Red, number> = { instagram: 2200, linkedin: 3000, tiktok: 2200, youtube: 5000 };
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

/** Datos del póster con su viñeta, en el orden en que se leen. */
const DATOS_POSTER: readonly (readonly [string, string])[] = [
  ["cuando", "🗓️"],
  ["donde", "📍"],
  ["quien", ""], // sin viñeta: a veces es una persona y a veces a quién va dirigido
  ["oferta", "🏷️"],
];

function textoPoster(estado: Estado, red: Red, credito: string): TextoPublicar {
  const t = estado.lienzo.textos[1] ?? {};
  const enlace = estado.run?.enlace ? `🔗 ${estado.run.enlace}` : "";
  const bloques = [
    [limpio(t.tipo_evento), limpio(t.titulo), limpio(t.bajada)].filter(Boolean).join("\n"),
    DATOS_POSTER.map(([campo, icono]) => (limpio(t[campo]) ? [icono, limpio(t[campo])].filter(Boolean).join(" ") : ""))
      .filter(Boolean)
      .join("\n"),
    [limpio(t.cta), enlace].filter(Boolean).join("\n"),
    credito,
  ].filter(Boolean);
  return { titulo: null, descripcion: recortar(bloques.join("\n\n"), TOPE_DESCRIPCION[red]) };
}

/** Reel solo: cada escena es un slide (portada → titulo, dato y frase → cuerpo, cierre → cta). */
function textoReel(estado: Estado, red: Red, mirar: string, credito: string): TextoPublicar {
  const textos = estado.lienzo.textos;
  const numeros = Object.keys(textos).map(Number).sort((a, b) => a - b);
  const gancho = limpio(textos[numeros[0] ?? 1]?.titulo);
  const cierre = numeros.find((n) => limpio(textos[n]?.cta) !== "");
  const puntos = numeros
    .filter((n) => n !== numeros[0] && n !== cierre)
    .map((n) => limpio(textos[n]?.cuerpo) || limpio(textos[n]?.titulo))
    .filter((t, i, todos) => t !== "" && t !== gancho && todos.indexOf(t) === i);
  const cta = cierre !== undefined ? limpio(textos[cierre]?.cta) : "";
  const bloques = [gancho, puntos.map((p) => `→ ${p}`).join("\n"), [cta, mirar].filter(Boolean).join("\n"), credito].filter(Boolean);
  return { titulo: red === "youtube" && gancho ? recortar(gancho, TOPE_TITULO) : null, descripcion: recortar(bloques.join("\n\n"), TOPE_DESCRIPCION[red]) };
}

/** `firma` (E4): «Sigue a @marca…», de `cuenta/marcaPropia.ts`; va antes de la fuente. Sin marca guardada, no hay. */
export function textoParaPublicar(estado: Estado, red: Red, firma = ""): TextoPublicar {
  const idioma: Idioma = estado.run?.idioma_salida ?? "es";
  const frases = FRASES[idioma] ?? FRASES.es;
  const fuente = estado.run?.fuente;
  const licencia = licenciaPublica(fuente?.licencia);
  const conLicencia = licencia ? ` (${licencia})` : "";
  const fuenteCitada = fuente ? `${frases.fuente}: ${limpio(fuente.atribucion)}${conLicencia}.` : "";
  const credito = [firma, fuenteCitada].filter(Boolean).join("\n\n");
  if (esPoster(estado)) return textoPoster(estado, red, credito);
  if (piezaVisible(estado) === "reel") return textoReel(estado, red, frases.mirar, credito);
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
    .map((n) => limpio(unirCampos(textos[n]).titulo)) // dato gigante: «15 minutos por reunión»
    .filter((t, i, todos) => t !== "" && t !== gancho && todos.indexOf(t) === i)
    // Un punto que ya está dentro de otro («El ruido se desvanece» y «El ruido se desvanece, queda tu espacio») sobra.
    .filter((t, _i, todos) => !todos.some((otro) => otro !== t && minuscula(otro).includes(minuscula(t))));
  const cta = cierre !== undefined ? limpio(textos[cierre]?.cta) : "";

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
