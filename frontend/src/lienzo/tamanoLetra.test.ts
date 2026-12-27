// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from "vitest";
import { aplicarTamanoLetra, LETRAS } from "./tamanoLetra.ts";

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
      aplicarTamanoLetra(s, s, 3, t, fabrica);
      expect(s.innerHTML).toBe(antes);
    }
  });

  it("pequeña achica el título y deja las cajas en su lugar", () => {
    const s = slide("Doce modos para tu ritmo de vida");
    aplicarTamanoLetra(s, s, 3, "pequena", fabrica);
    expect([fuente(s, "titulo"), fuente(s, "cuerpo")]).toEqual([50, 34]);
    expect(n(s, "rect", "y")).toBe(504);
  });

  it("grande agranda el título, empuja el texto con su caja y baja a lo sumo 140 px", () => {
    const s = slide("Doce modos para tu ritmo de vida y para el de toda tu familia");
    aplicarTamanoLetra(s, s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBeGreaterThan(80);
    const abajoTitulo = 360 + n(s, '[data-campo="{{titulo}}"]', "height");
    expect(n(s, "rect", "y")).toBeGreaterThan(504);
    expect(n(s, "rect", "y")).toBeGreaterThanOrEqual(abajoTitulo);
    expect(n(s, "rect", "y") + n(s, "rect", "height")).toBeLessThanOrEqual(864 + 140);
    const c = '[data-campo="{{cuerpo}}"]';
    expect(n(s, c, "y") + n(s, c, "height")).toBeLessThanOrEqual(840 + 140);
  });

  it("con un cuerpo largo, el texto no pasa del fondo", () => {
    const s = slide("Doce modos para tu ritmo de vida", "x".repeat(300));
    aplicarTamanoLetra(s, s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBeGreaterThanOrEqual(64);
    expect(n(s, '[data-campo="{{cuerpo}}"]', "y") + n(s, '[data-campo="{{cuerpo}}"]', "height")).toBeLessThanOrEqual(840 + 140);
  });

  it("cada efecto tiene su medida, y el pelo y el volumen no pasan de la letra plana", () => {
    for (const l of Object.values(LETRAS)) {
      expect(l.grande[0]).toBeGreaterThan(l.grande[1]);
      expect(l.pequena).toBeLessThan(1);
    }
    expect(LETRAS.peluche.grande[0]).toBeLessThan(LETRAS.corte.grande[0]);
    const s = slide("Doce modos");
    s.querySelector("div[data-texto]")!.setAttribute("class", "efecto efecto-peluche impacto");
    aplicarTamanoLetra(s, s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBe(LETRAS.peluche.grande[1]);
  });

  it("la foto cede hasta un cuarto de su alto, con su recorte, y sigue terminando en el mismo lugar", () => {
    document.body.innerHTML = `<div id="s"><svg><defs><clipPath id="r"><rect y="610" height="520"></rect></clipPath></defs>
      ${campo("titulo", 200, 124, 64, 68, "Doce modos para tu ritmo de vida y el de toda tu familia")}${campo("cuerpo", 360, 208, 36, 52, "x".repeat(150))}
      <g data-campo="{{imagen_apoyo_3}}"><rect y="610" height="520"></rect><g clip-path="url(#r)"><image y="610" height="520"></image></g></g></svg></div>`;
    const s = document.querySelector<HTMLElement>("#s")!;
    aplicarTamanoLetra(s, s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBeGreaterThan(80);
    const y = n(s, "image", "y");
    expect(y).toBeGreaterThan(610);
    expect(y).toBeLessThanOrEqual(610 + 130);
    expect(y + n(s, "image", "height")).toBe(1130);
    expect(n(s, "clipPath rect", "y")).toBe(y);
    expect(n(s, '[data-campo="{{cuerpo}}"]', "y") + n(s, '[data-campo="{{cuerpo}}"]', "height")).toBeLessThan(y);
  });

  it("los slides interiores usan la misma medida, sin bajar más de un 12 %", () => {
    const corto = "Doce modos", largo = "Doce modos para tu ritmo de vida y para el de toda tu familia";
    const lamina = (i: number, t: string) => `<g class="slide" id="slide-${i}">${campo("titulo", 360, 124, 64, 68, t)}${campo("cuerpo", 528, 312, 36, 52, "Un texto")}</g>`;
    document.body.innerHTML = `<div id="s"><svg>${lamina(3, corto)}${lamina(4, largo)}</svg></div>`;
    const s = document.querySelector<HTMLElement>("#s")!;
    const [a, b] = [s.querySelector<HTMLElement>("#slide-3")!, s.querySelector<HTMLElement>("#slide-4")!];
    aplicarTamanoLetra(s, a, 3, "grande", fabrica);
    aplicarTamanoLetra(s, b, 4, "grande", fabrica);
    expect(fuente(b, "titulo") / fuente(a, "titulo")).toBeGreaterThan(0.85);
    expect(b.style.visibility).toBe("");
  });

  it("la copia corrida de Corte y Trama no cuenta como texto que se sale", () => {
    for (const [efecto, corrida] of [["corte", 0.03], ["trama", 0.05]] as const) {
      const s = slide("Doce modos");
      const div = s.querySelector<HTMLElement>("div[data-texto]")!;
      div.setAttribute("class", `efecto efecto-${efecto} impacto`);
      Object.defineProperty(div, "clientWidth", { value: 900 });
      Object.defineProperty(div, "scrollWidth", { get: () => 900 + Math.ceil(parseFloat(div.style.fontSize) * corrida) });
      aplicarTamanoLetra(s, s, 3, "grande", fabrica);
      expect(fuente(s, "titulo")).toBe(LETRAS[efecto].grande[1]);
    }
  });

  it("nunca parte una palabra", () => {
    const larga = "Electroencefalografistas"; // 24 letras: a 64 px entra justo; a 1,4 veces, no
    const s = slide(larga);
    aplicarTamanoLetra(s, s, 3, "grande", fabrica);
    expect(larga.length * fuente(s, "titulo") * 0.5).toBeLessThanOrEqual(900);
  });

  it("las fuentes y los moldes no cambian", () => {
    const s = slide("Fuentes");
    aplicarTamanoLetra(s, s, 6, "grande", fabrica);
    expect(fuente(s, "titulo")).toBe(64);
    s.querySelector("svg")!.setAttribute("data-molde-activo", "dato");
    aplicarTamanoLetra(s, s, 3, "grande", fabrica);
    expect(fuente(s, "titulo")).toBe(64);
  });
});
