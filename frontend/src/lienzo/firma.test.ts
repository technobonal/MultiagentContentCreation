// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { Estado, FirmaMarca } from "../timeline/types.ts";
import { firmar, tintaSobre } from "./firma.ts";

const MARCA: FirmaMarca = { nombre: "Café Luna", usuario: "cafe.luna", logo: "logo-marca" };
const estado = (marca: FirmaMarca | undefined, pieza?: "poster", atribucion = "Autora") =>
  ({ runId: "run_a", run: { marca, pieza, fuente: { tipo: "documento", atribucion, licencia: "Uso interno" } }, verificaciones: {}, ledger: [] }) as unknown as Estado;

function lienzo(slides: string, fondo = "#0A0D18") {
  document.body.innerHTML = `<svg><rect id="fondo" fill="${fondo}"/>${slides}</svg>`;
  return document.body;
}
const CARRUSEL = '<g class="slide" id="slide-5"></g><g class="slide" id="slide-6"><g data-cede-a="firma"/></g>';
const PIE = `<g class="slide" id="slide-1">${["fuente_atribucion", "fuente_licencia", "sello_revision"]
  .map((c, i) => `<foreignObject x="94" y="${1164 + i * 34}" width="892" data-campo="{{${c}}}"></foreignObject>`).join("")}</g>`;
const textos = () => [...document.querySelectorAll(".firma-marca text")].map((t) => t.textContent);

describe("la firma en el carrusel", () => {
  it("va solo en el último slide, con logo, nombre y usuario, y el adorno que ocupaba el lugar se va", () => {
    const raiz = lienzo(CARRUSEL);
    firmar(raiz, raiz.querySelector("#slide-5")!, estado(MARCA));
    expect(document.querySelector(".firma-marca")).toBeNull();
    const ultimo = raiz.querySelector("#slide-6")!;
    firmar(raiz, ultimo, estado(MARCA));
    expect(textos()).toEqual(["Café Luna", "@cafe.luna"]);
    expect(ultimo.querySelector("image")?.getAttribute("data-ref")).toBe("/api/runs/run_a/imagenes/logo-marca");
    expect(ultimo.querySelector<SVGElement>("[data-cede-a]")?.style.display).toBe("none");
    // Pintar de nuevo no recarga el logo; sin marca, todo vuelve a como era.
    const antes = ultimo.querySelector("image");
    firmar(raiz, ultimo, estado(MARCA));
    expect(ultimo.querySelector("image")).toBe(antes);
    firmar(raiz, ultimo, estado(undefined));
    expect(document.querySelector(".firma-marca")).toBeNull();
    expect(ultimo.querySelector<SVGElement>("[data-cede-a]")?.style.display).toBe("");
  });

  it("un usuario largo se achica hasta entrar, y no repite el nombre si es el mismo", () => {
    const raiz = lienzo(CARRUSEL);
    firmar(raiz, raiz.querySelector("#slide-6")!, estado({ nombre: "Luna", usuario: "x".repeat(30) }));
    const tamano = Number(document.querySelectorAll(".firma-marca text")[1]!.getAttribute("font-size"));
    expect(tamano * 31 * 0.62).toBeLessThanOrEqual(440);
    firmar(raiz, raiz.querySelector("#slide-6")!, estado({ nombre: "Café Luna", usuario: "caféluna".normalize() }));
    expect(textos()).toEqual(["@caféluna"]);
  });

  it("escribe con el color que se lee sobre el fondo", () => {
    expect([tintaSobre("#3FD3EA"), tintaSobre("#6FF2C2"), tintaSobre("#3B49DF"), tintaSobre("#120A3A")]).toEqual(["#0B0B10", "#0B0B10", "#FFFFFF", "#FFFFFF"]);
  });
});

describe("la firma en el póster", () => {
  const ancho = () => Number(document.querySelector('[data-campo="{{fuente_atribucion}}"]')!.getAttribute("width"));

  it("va al pie y los textos de la fuente le dejan lugar", () => {
    const raiz = lienzo(PIE);
    const slide = raiz.querySelector("#slide-1")!;
    firmar(raiz, slide, estado(MARCA, "poster"));
    expect(textos()).toEqual(["Café Luna", "@cafe.luna"]);
    expect(94 + ancho()).toBeLessThanOrEqual(986 - 84 - 16 - 300);
    firmar(raiz, slide, estado(undefined, "poster"));
    expect(ancho()).toBe(892);
  });

  it("con un autor muy largo queda solo el logo, y sin logo no firma: el crédito manda", () => {
    const raiz = lienzo(PIE);
    const slide = raiz.querySelector("#slide-1")!;
    const largo = "Secretaría de Salud y Asistencia del Gobierno Federal";
    firmar(raiz, slide, estado(MARCA, "poster", largo));
    expect([textos(), slide.querySelectorAll("image").length]).toEqual([[], 1]);
    firmar(raiz, slide, estado({ nombre: "Luna" }, "poster", largo));
    expect([document.querySelector(".firma-marca"), ancho()]).toEqual([null, 892]);
  });
});
