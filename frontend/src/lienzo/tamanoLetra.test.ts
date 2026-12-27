// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { aplicarTamanoLetra } from "./tamanoLetra.ts";

/** Medidor falso: cada letra ocupa media fuente de ancho en una caja de 900 px, y corta la palabra que no entra. */
const fabrica = (div: HTMLElement) => (texto: string, fuente: number, linea: number) => {
  div.style.fontSize = `${fuente}px`;
  div.style.lineHeight = `${linea}px`;
  return Math.max(1, Math.ceil((texto.length * fuente * 0.5) / 900));
};

const campo = (nombre: string, y: number, alto: number, fuente: number, linea: number, texto: string, extra = "") =>
  `<foreignObject y="${y}" height="${alto}" data-campo="{{${nombre}}}" data-lineas-max="2" ${extra}><div data-texto="${texto}" style="font-size:${fuente}px;line-height:${linea}px;height:${alto}px">${texto}</div></foreignObject>`;

function slide(titulo: string, cuerpo = "Un texto corto", extra = ""): HTMLElement {
  document.body.innerHTML = `<div id="s"><svg>${campo("titulo", 360, 124, 64, 68, titulo)}
    <rect y="504" height="360" data-ancla="{{cuerpo}}"></rect>${campo("cuerpo", 528, 312, 36, 52, cuerpo, extra)}</svg></div>`;
  return document.querySelector<HTMLElement>("#s")!;
}
const fuente = (s: HTMLElement, n: string) => parseFloat(s.querySelector<HTMLElement>(`[data-campo="{{${n}}}"] div`)!.style.fontSize);
const n = (s: HTMLElement, sel: string, a: string) => Number(s.querySelector(sel)!.getAttribute(a));

describe("tamaño de letra", () => {
  beforeEach(() => { document.body.innerHTML = ""; });

  it("mediana (o sin elegir) no toca nada", () => {
    for (const t of [undefined, "mediana"] as const) {
      const s = slide("Doce modos para tu ritmo de vida");
      const antes = s.innerHTML;
      aplicarTamanoLetra(s, 3, t, fabrica);
      expect(s.innerHTML).toBe(antes);
    }
  });

  it("pequeña achica el título y deja las cajas en su lugar", () => {
    const s = slide("Doce modos para tu ritmo de vida");
    aplicarTamanoLetra(s, 3, "pequena", fabrica);
    expect([fuente(s, "titulo"), fuente(s, "cuerpo")]).toEqual([50, 34]);
    expect(n(s, "rect", "y")).toBe(504);
  });

  it("grande agranda el título, empuja el texto con su caja y no pasa del fondo", () => {
    const s = slide("Doce modos para tu ritmo de vida y para el de toda tu familia");
    aplicarTamanoLetra(s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBeGreaterThan(80);
    const abajoTitulo = 360 + n(s, '[data-campo="{{titulo}}"]', "height");
    expect(n(s, "rect", "y")).toBeGreaterThan(504);
    expect(n(s, "rect", "y")).toBeGreaterThanOrEqual(abajoTitulo);
    expect(n(s, "rect", "y") + n(s, "rect", "height")).toBe(864);
    const c = '[data-campo="{{cuerpo}}"]';
    expect(n(s, c, "y") + n(s, c, "height")).toBe(840);
  });

  it("si no hay lugar, grande queda igual que mediana", () => {
    const s = slide("Doce modos para tu ritmo de vida", "x".repeat(300));
    aplicarTamanoLetra(s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBeGreaterThanOrEqual(64);
    expect(n(s, '[data-campo="{{cuerpo}}"]', "y") + n(s, '[data-campo="{{cuerpo}}"]', "height")).toBe(840);
  });

  it("nunca parte una palabra", () => {
    const larga = "Electroencefalografistas"; // 24 letras: a 64 px entra justo; a 1,4 veces, no
    const s = slide(larga);
    aplicarTamanoLetra(s, 3, "grande", fabrica);
    expect(larga.length * fuente(s, "titulo") * 0.5).toBeLessThanOrEqual(900);
  });

  it("las fuentes y los moldes no cambian", () => {
    const s = slide("Fuentes");
    aplicarTamanoLetra(s, 6, "grande", fabrica);
    expect(fuente(s, "titulo")).toBe(64);
    s.querySelector("svg")!.setAttribute("data-molde-activo", "dato");
    aplicarTamanoLetra(s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBe(64);
  });
});
