// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { ALTO_MASCOTA, type Pose, poseDelSlide, ponerMascota } from "./mascota.ts";

const IMAGENES = Object.fromEntries(
  ["lupa", "piensa", "sorpresa", "duda", "lista", "senala", "sello"].map((p) => [p, { href: `data:${p}`, proporcion: 1 }]),
) as Record<Pose, { href: string; proporcion: number }>;

const barra = (n: number) =>
  `<g id="progreso-${n}">` + [0, 1, 2].map((i) => `<rect x="${80 + i * 160}" y="1180" width="140" height="6"/>`).join("") + "</g>";
const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg">' +
  `<g id="slide-1" data-rol="gancho">${barra(1)}</g>` +
  `<g id="slide-2" data-rol="desarrollo" data-molde-activo="dato">${barra(2)}</g>` +
  `<g id="slide-3" data-rol="desarrollo" data-molde-activo="carta">${barra(3)}</g></svg>`;

const doc = (t: string) => new DOMParser().parseFromString(t, "image/svg+xml");

describe("mascota", () => {
  it("la pose sale del molde y, si no hay, del rol", () => {
    expect(poseDelSlide("gancho", null)).toBe("lupa");
    expect(poseDelSlide("desarrollo", "comparacion")).toBe("duda");
    expect(poseDelSlide("fuentes", null)).toBe("sello");
    expect(poseDelSlide("desarrollo", "carta")).toBeNull();
    expect(poseDelSlide("otro", null)).toBe("piensa");
  });

  it("Kira va bajo el tramo de su slide en la barra de progreso", () => {
    const d = doc(ponerMascota(SVG, IMAGENES));
    const uno = d.querySelector('[id="slide-1"] image.mascota')!;
    expect(uno.getAttribute("data-pose")).toBe("lupa");
    expect(uno.getAttribute("href")).toBe("data:lupa");
    expect(Number(uno.getAttribute("x")) + ALTO_MASCOTA / 2).toBe(80 + 70); // centrada en el tramo 1
    const dos = d.querySelector('[id="slide-2"] image.mascota')!;
    expect(dos.getAttribute("data-pose")).toBe("sorpresa");
    expect(Number(dos.getAttribute("x")) + ALTO_MASCOTA / 2).toBe(240 + 70); // tramo 2
    expect(Number(dos.getAttribute("y"))).toBe(1180 + 6 + 10); // debajo de la barra, en el margen libre
    expect(d.querySelector('[id="slide-3"] image.mascota')).toBeNull(); // la carta ya muestra a Kira
  });

  it("sin barra de progreso el SVG queda igual", () => {
    const simple = '<svg xmlns="http://www.w3.org/2000/svg"><g id="slide-1"/></svg>';
    expect(ponerMascota(simple, IMAGENES)).toBe(simple);
  });
});
