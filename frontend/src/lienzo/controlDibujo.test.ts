import { describe, expect, it } from "vitest";
import { aSlide, medirProblemas, type CajaTexto, type MedidaSlide, type Rect } from "./controlDibujo.ts";

const r = (x: number, y: number, ancho: number, alto: number): Rect => ({ x, y, ancho, alto });

function texto(campo: string, caja: Rect, tinta: Rect[], extra: Partial<CajaTexto> = {}): CajaTexto {
  return { campo, caja, tinta, lineaPx: 60, desborda: false, ...extra };
}

const medida = (textos: CajaTexto[], fotos: Rect[] = [], slide = 2): MedidaSlide => ({ slide, textos, fotos });

describe("medirProblemas", () => {
  it("un slide bien dibujado no tiene problemas, pero queda medido", () => {
    const c = medirProblemas([medida([texto("titulo", r(80, 840, 920, 200), [r(80, 850, 700, 60), r(80, 910, 500, 60)])], [r(0, 200, 1080, 620)])]);
    expect(c).toEqual({ slides: [2], problemas: [] });
  });

  it("detecta el título que se mete bajo la foto (run_55b92078: y=790 sobre la foto hasta 820)", () => {
    const c = medirProblemas([medida([texto("titulo", r(80, 790, 920, 210), [r(80, 790, 800, 70)])], [r(80, 200, 920, 620)])]);
    expect(c.problemas).toEqual([expect.objectContaining({ slide: 2, campo: "titulo", tipo: "texto_sobre_foto" })]);
  });

  it("un roce chico con la foto no cuenta", () => {
    const c = medirProblemas([medida([texto("titulo", r(80, 816, 920, 210), [r(80, 816, 800, 70)])], [r(80, 200, 920, 620)])]);
    expect(c.problemas).toEqual([]);
  });

  it("una foto de fondo (casi todo el slide) no es problema", () => {
    const c = medirProblemas([medida([texto("titulo", r(80, 600, 920, 200), [r(80, 600, 800, 70)])], [r(0, 0, 1080, 1350)])]);
    expect(c.problemas).toEqual([]);
  });

  it("texto que no entra en su caja: por el ajuste o por la medida", () => {
    const porAjuste = medirProblemas([medida([texto("cuerpo", r(80, 900, 920, 120), [r(80, 900, 900, 60)], { desborda: true })])]);
    const porMedida = medirProblemas([medida([texto("cuerpo", r(80, 900, 920, 120), [r(80, 900, 900, 60), r(80, 960, 900, 60), r(80, 1020, 900, 60)])])]);
    expect(porAjuste.problemas.map((p) => p.tipo)).toEqual(["texto_cortado"]);
    expect(porMedida.problemas.map((p) => p.tipo)).toEqual(["texto_cortado"]);
  });

  it("media línea de más se tolera (rasgos de letras con efecto)", () => {
    const c = medirProblemas([medida([texto("titulo", r(80, 900, 920, 120), [r(80, 900, 900, 60), r(80, 960, 900, 60), r(80, 1020, 900, 25)])])]);
    expect(c.problemas).toEqual([]);
  });

  it("un número enorme no sale del slide por la caja de su fuente (run_55b92078, 860 px)", () => {
    const c = medirProblemas([medida([texto("numero", r(40, 90, 1000, 720), [r(40, -93, 978, 1118)], { lineaPx: 688 })])]);
    expect(c.problemas).toEqual([]);
  });

  it("letras fuera del borde del slide", () => {
    const c = medirProblemas([medida([texto("cta", r(80, 1200, 1100, 140), [r(80, 1200, 1050, 60)])])]);
    expect(c.problemas.map((p) => p.tipo)).toEqual(["fuera_del_slide"]);
  });

  it("slides ordenados sin repetir y textos vacíos ignorados", () => {
    const c = medirProblemas([medida([texto("titulo", r(0, 0, 10, 10), [])], [], 3), medida([], [], 1)]);
    expect(c).toEqual({ slides: [1, 3], problemas: [] });
  });
});

describe("aSlide", () => {
  it("pasa de pantalla a unidades del slide con la matriz inversa", () => {
    // Pantalla = slide * 0.5 + 100  →  inversa: slide = (pantalla - 100) * 2
    const inv = { a: 2, b: 0, c: 0, d: 2, e: -200, f: -200 };
    expect(aSlide({ left: 100, top: 150, right: 200, bottom: 175 }, inv)).toEqual(r(0, 100, 200, 50));
  });
});
