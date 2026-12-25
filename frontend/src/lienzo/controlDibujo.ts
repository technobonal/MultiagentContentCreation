/**
 * controlDibujo.ts — Control del slide terminado, tanda 2: mide por código el dibujo real de cada slide.
 *
 * Mientras el run espera la decisión, el lienzo pinta cada slide a tamaño real (como la exportación), mide dónde quedaron
 * las letras y las fotos, y manda los problemas a `POST /api/runs/{id}/control_dibujo`. Sin LLM: geometría pura.
 * La parte pura (`medirProblemas`) se prueba sin navegador; `medirSlideDOM` lee las cajas del DOM ya pintado.
 */
import type { PayloadControlDibujo, ProblemaDibujo } from "../timeline/types.ts";
import { nombreDeCampo } from "./pintarLienzo.ts";

export const ANCHO_SLIDE = 1080;
export const ALTO_SLIDE = 1350;
/** Una foto que cubre al menos esta parte del slide es un fondo: el texto puede ir encima. */
export const FONDO_MIN = 0.6;
/** Pisada mínima de letras sobre una foto para contarla (evita roces de un píxel). */
export const PISADA_ALTO_MIN = 6;
export const PISADA_ANCHO_MIN = 20;
/** Tolerancia en el borde del slide, en px. */
export const TOLERANCIA_BORDE = 4;

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

export interface CajaTexto {
  readonly campo: string;
  readonly caja: Rect;
  /** Una caja por fragmento de línea del texto (Range.getClientRects), en unidades del slide. */
  readonly tinta: readonly Rect[];
  readonly lineaPx: number;
  /** El ajuste de tamaño no logró que entrara. */
  readonly desborda: boolean;
}

export interface MedidaSlide {
  readonly slide: number;
  readonly textos: readonly CajaTexto[];
  readonly fotos: readonly Rect[];
}

function cruce(a: Rect, b: Rect): { ancho: number; alto: number } {
  const ancho = Math.min(a.x + a.ancho, b.x + b.ancho) - Math.max(a.x, b.x);
  const alto = Math.min(a.y + a.alto, b.y + b.alto) - Math.max(a.y, b.y);
  return { ancho: Math.max(0, ancho), alto: Math.max(0, alto) };
}

const esFondo = (f: Rect) => (f.ancho * f.alto) / (ANCHO_SLIDE * ALTO_SLIDE) >= FONDO_MIN;

/**
 * La caja de una línea que da el navegador abarca todo el alto de la fuente (ascendente + descendente), que en una
 * fuente enorme (un número de 860 px) sobresale mucho de las letras. Se recorta al alto de línea, centrada.
 */
function alLineaPx(r: Rect, lineaPx: number): Rect {
  if (!(lineaPx > 0) || r.alto <= lineaPx) return r;
  return { ...r, y: r.y + (r.alto - lineaPx) / 2, alto: lineaPx };
}

function problemasDeTexto(slide: number, t: CajaTexto, fotos: readonly Rect[]): ProblemaDibujo[] {
  const tinta = t.tinta.filter((r) => r.ancho > 0 && r.alto > 0).map((r) => alLineaPx(r, t.lineaPx));
  if (tinta.length === 0) return [];
  const problemas: ProblemaDibujo[] = [];
  const nuevo = (tipo: ProblemaDibujo["tipo"], explicacion: string) => problemas.push({ slide, campo: t.campo, tipo, explicacion });

  const fuera = tinta.some(
    (r) => r.x < -TOLERANCIA_BORDE || r.y < -TOLERANCIA_BORDE
      || r.x + r.ancho > ANCHO_SLIDE + TOLERANCIA_BORDE || r.y + r.alto > ALTO_SLIDE + TOLERANCIA_BORDE,
  );
  if (fuera) nuevo("fuera_del_slide", "Parte del texto queda fuera del borde del slide.");

  const abajo = Math.max(...tinta.map((r) => r.y + r.alto));
  const arriba = Math.min(...tinta.map((r) => r.y));
  const sobra = t.lineaPx / 2;
  if (t.desborda || abajo > t.caja.y + t.caja.alto + sobra || arriba < t.caja.y - sobra) {
    nuevo("texto_cortado", "El texto no entra en su caja y se corta.");
  }

  const pisada = fotos.filter((f) => !esFondo(f)).some((f) =>
    tinta.some((r) => {
      const c = cruce(r, f);
      return c.alto >= PISADA_ALTO_MIN && c.ancho >= PISADA_ANCHO_MIN;
    }),
  );
  if (pisada) nuevo("texto_sobre_foto", "Las letras se meten sobre la foto.");
  return problemas;
}

/** Arma el control de los slides medidos: qué slides y qué problemas tiene cada uno. */
export function medirProblemas(medidas: readonly MedidaSlide[]): PayloadControlDibujo {
  const slides = [...new Set(medidas.map((m) => m.slide))].sort((a, b) => a - b);
  const problemas = medidas.flatMap((m) => m.textos.flatMap((t) => problemasDeTexto(m.slide, t, m.fotos)));
  return { slides, problemas: problemas.slice(0, 40) };
}

// ---------- DOM ----------

type Matriz = Pick<DOMMatrix, "a" | "b" | "c" | "d" | "e" | "f">;

/** Pasa un rectángulo de pantalla a unidades del slide con la inversa de su matriz. */
export function aSlide(r: Pick<DOMRect, "left" | "top" | "right" | "bottom">, inv: Matriz): Rect {
  const p = (x: number, y: number) => ({ x: inv.a * x + inv.c * y + inv.e, y: inv.b * x + inv.d * y + inv.f });
  const esquinas = [p(r.left, r.top), p(r.right, r.top), p(r.left, r.bottom), p(r.right, r.bottom)];
  const xs = esquinas.map((q) => q.x);
  const ys = esquinas.map((q) => q.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, ancho: Math.max(...xs) - x, alto: Math.max(...ys) - y };
}

/**
 * Las cajas de las LETRAS de un campo. Solo nodos de texto: la lámina de hebras del Peluche es una imagen con margen
 * transparente que mide más que las letras, y ponía en rojo un número que entraba bien (2026-12-25, run_2f3d7730).
 */
export function cajasDeLetras(div: HTMLElement): DOMRect[] {
  const cajas: DOMRect[] = [];
  const nodos = document.createTreeWalker(div, NodeFilter.SHOW_TEXT);
  while (nodos.nextNode()) {
    const rango = document.createRange();
    rango.selectNodeContents(nodos.currentNode);
    cajas.push(...Array.from(rango.getClientRects()));
  }
  return cajas;
}

/** Mide un slide ya pintado (`g.slide#slide-N` dentro de un SVG con layout). `desbordes` = campos que no entraron. */
export function medirSlideDOM(slide: SVGGElement, numero: number, desbordes: ReadonlySet<string> = new Set()): MedidaSlide | null {
  const inv = slide.getScreenCTM()?.inverse();
  if (!inv) return null;
  const textos: CajaTexto[] = [];
  const fotos: Rect[] = [];
  for (const campoEl of Array.from(slide.querySelectorAll<SVGElement>("[data-campo]"))) {
    if (campoEl.style.display === "none") continue;
    const campo = nombreDeCampo(campoEl.getAttribute("data-campo") ?? "");
    const div = campoEl.querySelector<HTMLElement>("div");
    if (div) {
      if (!div.textContent?.trim()) continue;
      const tinta = cajasDeLetras(div).map((r) => aSlide(r, inv));
      const lineaPx = Number.parseFloat(getComputedStyle(div).lineHeight) || 0;
      textos.push({ campo, caja: aSlide(campoEl.getBoundingClientRect(), inv), tinta, lineaPx, desborda: desbordes.has(campo) });
    } else {
      const img = campoEl.querySelector("image[data-cargada='true']");
      if (img) fotos.push(aSlide(img.getBoundingClientRect(), inv));
    }
  }
  return { slide: numero, textos, fotos };
}
