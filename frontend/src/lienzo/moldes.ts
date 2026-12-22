/**
 * moldes.ts — Slides especiales (dato gigante, comparación, lista). Funciones puras, sin red.
 *
 * El SVG de la plantilla trae cada molde una sola vez, afuera de los slides (`<g class="molde" data-molde="dato">`).
 * El run dice en `plantilla_elegida.moldes` qué slide usa cuál: acá se copia el dibujo adentro del slide.
 */
import type { MoldeDeSlide } from "../timeline/types.ts";

/**
 * Pone cada molde en su slide: saca el dibujo de siempre, conserva el progreso (teñido con `data-tinta` para que se
 * lea sobre el fondo del molde) y quita del SVG los moldes sin usar. Un molde que la plantilla no tiene se ignora.
 */
export function aplicarMoldes(texto: string, moldes: readonly MoldeDeSlide[] = []): string {
  if (!texto.includes("data-molde=")) return texto;
  const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
  // Un SVG roto se devuelve tal cual: parsearPlantilla da el error claro.
  if (doc.querySelector("parsererror")) return texto;
  const originales = new Map(
    Array.from(doc.querySelectorAll(".molde")).map((m) => [m.getAttribute("data-molde"), m] as const),
  );
  // Páginas reales del carrusel (`slide-N` es un molde de la plantilla, no una página).
  const total = Array.from(doc.querySelectorAll('[id^="slide-"]')).filter((g) => /^slide-\d+$/.test(g.id)).length;
  for (const { slide, molde } of moldes) {
    const destino = doc.querySelector(`[id="slide-${slide}"]`);
    const dibujo = originales.get(molde);
    if (!destino || !dibujo) continue;
    const progreso = destino.querySelector('[id^="progreso-"]');
    const tinta = dibujo.getAttribute("data-tinta");
    if (progreso && tinta) {
      for (const el of Array.from(progreso.querySelectorAll("[fill]"))) el.setAttribute("fill", tinta);
    }
    const copia = dibujo.cloneNode(true) as Element;
    // La carta coleccionable dice su lugar en el carrusel («3/6»): lo calcula el código, nunca el LLM.
    for (const numero of Array.from(copia.querySelectorAll("[data-carta-numero]"))) {
      numero.textContent = `${slide}/${total}`;
    }
    destino.replaceChildren(copia, ...(progreso ? [progreso] : []));
    destino.setAttribute("data-molde-activo", molde);
  }
  for (const original of originales.values()) original.remove();
  return new XMLSerializer().serializeToString(doc);
}

// Campos que solos no dicen nada: se leen unidos al que completan (igual que `unir_campos` en backend/app/moldes.py).
const UNIONES: readonly (readonly [string, string, string])[] = [
  ["numero", "titulo", " "],
  ["lado_a", "texto_a", ": "],
  ["lado_b", "texto_b", ": "],
];

/** «15» + «minutos por reunión» = una sola frase. Un slide sin campos de molde sale igual. */
export function unirCampos(campos: Readonly<Record<string, string | undefined>> | undefined): Record<string, string | undefined> {
  const salida: Record<string, string | undefined> = { ...campos };
  for (const [corto, largo, nexo] of UNIONES) {
    if (salida[corto] && salida[largo]) {
      salida[largo] = `${salida[corto]}${nexo}${salida[largo]}`;
      delete salida[corto];
    }
  }
  return salida;
}

/** Minutos que dice el dato gigante («15» + «minutos…»), de 1 a 60; null si la cifra no son minutos. */
export function minutosDelDato(numero: string, titulo: string): number | null {
  if (!/^\s*(min\b|minutos?\b)/i.test(titulo) || !/^\s*\d{1,2}\s*$/.test(numero)) return null;
  const n = Number(numero);
  return n >= 1 && n <= 60 ? n : null;
}

/** Porción del reloj que ocupan `minutos`, desde las 12 y en el sentido de las agujas. */
export function porcionDeReloj(cx: number, cy: number, r: number, minutos: number): string {
  if (minutos >= 60) return `M${cx} ${cy - r}A${r} ${r} 0 1 1 ${cx} ${cy + r}A${r} ${r} 0 1 1 ${cx} ${cy - r}Z`;
  const angulo = (minutos / 60) * 2 * Math.PI;
  const x = Math.round(cx + r * Math.sin(angulo));
  const y = Math.round(cy - r * Math.cos(angulo));
  return `M${cx} ${cy}V${cy - r}A${r} ${r} 0 ${minutos > 30 ? 1 : 0} 1 ${x} ${y}Z`;
}

/** El reloj del dato gigante se dibuja solo si la cifra son minutos: con otra unidad diría algo falso. */
export function pintarReloj(slide: ParentNode): void {
  const texto = (campo: string) =>
    slide.querySelector(`[data-campo="{{${campo}}}"]`)?.querySelector<HTMLElement>("div")?.dataset.texto ?? "";
  for (const reloj of Array.from(slide.querySelectorAll<SVGElement>("[data-reloj]"))) {
    const minutos = minutosDelDato(texto("numero"), texto("titulo"));
    reloj.style.display = minutos === null ? "none" : "";
    const [cx = 0, cy = 0, r = 0] = (reloj.getAttribute("data-reloj") ?? "").split(" ").map(Number);
    if (minutos !== null) reloj.querySelector("path")?.setAttribute("d", porcionDeReloj(cx, cy, r, minutos));
  }
}
