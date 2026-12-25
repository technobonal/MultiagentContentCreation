// @vitest-environment happy-dom
/** run_2f3d7730: figuras que chocaban con el título, un rojo falso por el Peluche y un sello mal contado. */
import { describe, expect, it } from "vitest";
import { calcularSello } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import type { Informe } from "./aprobacion.ts";
import { cajasDeLetras } from "./controlDibujo.ts";
import { acomodarAdornos, ajustarADisposicion } from "./pintarLienzo.ts";
import { cuerpoTodosLosRojos, soloDibujo } from "./reverificar.ts";

function slide(y: number): Element {
  const raiz = document.createElement("div");
  raiz.innerHTML = `<svg><g><g data-adorno="titulo" data-x="80" data-arriba="106" data-abajo="326"></g><foreignObject y="${y}" data-campo="{{titulo}}"></foreignObject></g></svg>`;
  return raiz.querySelector("g")!;
}

/** Borde de abajo de la figura después de acomodarla. */
function abajo(s: Element): number {
  const m = /translate\([-\d.]+ ([-\d.]+)\) scale\(([\d.]+)\)/.exec(s.querySelector("[data-adorno]")?.getAttribute("transform") ?? "");
  return m ? Number(m[1]) + 326 * Number(m[2]) : 326;
}

describe("figuras de arriba del título", () => {
  it("con el título en su lugar no cambian", () => {
    const s = slide(360);
    acomodarAdornos(s);
    expect(s.querySelector("[data-adorno]")?.hasAttribute("transform")).toBe(false);
  });

  it.each([200, 150])("con el título en y=%i quedan enteras por encima", (y) => {
    const s = slide(y);
    acomodarAdornos(s);
    expect(abajo(s)).toBeLessThanOrEqual(y - 29);
  });

  it("vuelven a su tamaño si el título baja", () => {
    const s = slide(200);
    acomodarAdornos(s);
    s.querySelector("foreignObject")!.setAttribute("y", "360");
    acomodarAdornos(s);
    expect(s.querySelector("[data-adorno]")?.hasAttribute("transform")).toBe(false);
  });
});

it("sin efecto, la letra se achica si las líneas del título no entran en la caja que deja la foto", () => {
  const raiz = document.createElement("div");
  raiz.innerHTML = `<svg><foreignObject y="230" height="330" data-lineas-max="3"><div style="line-height:108px"></div></foreignObject></svg>`;
  const campo = raiz.querySelector<SVGElement>("foreignObject")!;
  const caja = { y: 200, alto: 148, lineas_max: 2 };
  expect(ajustarADisposicion(campo, caja, 330)).toEqual(caja); // la caja no crece: solo cambia la letra
  expect(Number(campo.querySelector("div")!.dataset.factor)).toBeCloseTo(148 / 216);
  ajustarADisposicion(campo, undefined, 330);
  expect(campo.querySelector("div")!.dataset.factor).toBeUndefined();
});

it("mide las letras y no la lámina de hebras del Peluche", () => {
  const div = document.createElement("div");
  div.innerHTML = '268<img class="hebras">';
  const medidos: Node[] = [];
  const original = document.createRange;
  document.createRange = () =>
    ({ selectNodeContents: (n: Node) => medidos.push(n), getClientRects: () => [{}] }) as unknown as Range;
  expect(cajasDeLetras(div)).toHaveLength(1);
  document.createRange = original;
  expect(medidos.map((n) => n.textContent)).toEqual(["268"]);
});

describe("rojo solo de dibujo", () => {
  const fila = (n: number, ...motivos: string[]) => ({ slide: n, color: motivos.length ? "rojo" : "verde", motivos, avisos: [] });
  const informe = {
    slides: [fila(1), fila(2, "Hallazgo h1 (mayor): x"), fila(3, "Dibujo (fuera del slide, «numero»): y"),
      fila(4, "Dibujo (texto cortado, «titulo»): z", "Hallazgo h2 (mayor): x")],
  } as unknown as Informe;

  it("no se le pide al agente", () => {
    expect([1, 2, 3, 4].map((n) => soloDibujo(informe, n))).toEqual([false, false, true, false]);
    expect(cuerpoTodosLosRojos(informe)).toEqual({ slides: [2, 4], modo: "agente" });
  });
});

it("el sello no mezcla veredictos viejos cuando la re-revisión numera de nuevo", () => {
  const v = (seq: number, slide: number, afirmacion: string, veredicto = "respaldada") => ({ seq, slide, afirmacion, veredicto, clasificacion: "factual" });
  const reg = (...historial: ReturnType<typeof v>[]) => ({ actual: historial[historial.length - 1], historial });
  // Slide 1: a1, a2 (rechazada) → reescrito: a1. Slide 2: a3 → re-verificado dos veces como a1, sin cambios.
  const ledger = {
    a1: reg(v(1, 1, "A"), v(5, 1, "A2"), v(8, 2, "C"), v(9, 2, "C")),
    a2: reg(v(2, 1, "B", "no_respaldada")),
    a3: reg(v(3, 2, "C")),
  } as unknown as Estado["ledger"];
  expect(calcularSello(ledger)).toEqual({ afirmaciones_respaldadas: 2, afirmaciones_totales: 2 });
});
