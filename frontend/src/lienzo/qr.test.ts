// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { caminoQr, pintarQr } from "./qr.ts";

/** Hueco como en las plantillas: tarjeta clara + área punteada con el color de tinta en el trazo. */
function hueco(): SVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.innerHTML =
    '<g id="qr" class="hueco-qr" data-campo="{{qr_enlace}}" data-opcional="true"><title>Código QR del enlace</title>' +
    '<rect x="800" y="930" width="200" height="200" fill="#F8FAFC"/>' +
    '<rect x="812" y="942" width="176" height="176" fill="none" stroke="#0F172A" stroke-dasharray="10 8"/></g>';
  return svg.querySelector("g") as SVGElement;
}

/** Coordenadas de cada módulo del trazado. */
function modulos(d: string): Array<[number, number]> {
  return [...d.matchAll(/M([\d.]+) ([\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
}

describe("caminoQr", () => {
  it("es determinista y queda dentro del área, con un módulo de margen", () => {
    const d = caminoQr("https://ejemplo.com/inscripcion", 812, 942, 176);
    expect(d).toBe(caminoQr("https://ejemplo.com/inscripcion", 812, 942, 176));
    const puntos = modulos(d);
    expect(puntos.length).toBeGreaterThan(100);
    for (const [x, y] of puntos) {
      expect(x).toBeGreaterThan(812);
      expect(y).toBeGreaterThan(942);
      expect(x).toBeLessThan(988);
      expect(y).toBeLessThan(1118);
    }
    // La esquina del patrón de posición (arriba a la izquierda) es oscura: primer módulo tras el margen.
    const [x0, y0] = puntos[0] ?? [0, 0];
    expect(x0).toBeCloseTo(y0 - 942 + 812, 1);
  });

  it("enlaces distintos dan trazados distintos", () => {
    expect(caminoQr("https://a.com", 0, 0, 100)).not.toBe(caminoQr("https://b.com", 0, 0, 100));
  });
});

describe("pintarQr", () => {
  it("con enlace dibuja los módulos con la tinta del área y oculta el punteado", () => {
    const g = hueco();
    pintarQr(g, "https://ejemplo.com/año", true);
    const path = g.querySelector("path.qr-modulos");
    expect(path?.getAttribute("fill")).toBe("#0F172A");
    // El enlace se codifica en ASCII.
    expect(path?.getAttribute("data-enlace")).toBe("https://ejemplo.com/a%C3%B1o");
    expect((g.querySelectorAll("rect")[1] as SVGElement).style.display).toBe("none");
    expect(g.style.display).toBe("");
    expect(g.querySelector("title")?.textContent).toContain("ejemplo.com");
  });

  it("sin enlace (o con uno inválido) oculta el hueco opcional y quita el QR anterior", () => {
    const g = hueco();
    pintarQr(g, "https://ejemplo.com", true);
    pintarQr(g, undefined, true);
    expect(g.querySelector("path.qr-modulos")).toBeNull();
    expect(g.style.display).toBe("none");
    const g2 = hueco();
    pintarQr(g2, "no es una url", true);
    expect(g2.style.display).toBe("none");
  });
});
