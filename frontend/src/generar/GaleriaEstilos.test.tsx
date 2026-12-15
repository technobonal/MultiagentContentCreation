// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CATALOGO_ESTILOS, type FichaEstilo } from "@video/estilos/catalogo";
import { GaleriaEstilos } from "./GaleriaEstilos.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ficha = (id: string, tonos: FichaEstilo["tonos"]): FichaEstilo =>
  ({ id, nombre: `Estilo ${id}`, descripcion: "", tonos }) as unknown as FichaEstilo;
const CINCO = [ficha("a", ["energico"]), ficha("b", ["minimal"]), ficha("c", ["elegante"]), ficha("d", ["energico"]), ficha("e", ["elegante"])];

let raiz: Root | null = null;
let contenedor: HTMLDivElement;
function montar(el: React.ReactElement) {
  contenedor = document.createElement("div");
  document.body.appendChild(contenedor);
  raiz = createRoot(contenedor);
  act(() => raiz!.render(el));
}
afterEach(() => {
  act(() => raiz?.unmount());
  contenedor.remove();
});

const nombresDestacados = () =>
  [...contenedor.querySelectorAll(".estilos-reel .estilo-reel-nombre")].map((n) => n.textContent);

describe("GaleriaEstilos", () => {
  it("con 2 estilos muestra las dos tarjetas y no ofrece «Más estilos»", () => {
    montar(<GaleriaEstilos elegido="a" onElegir={() => undefined} catalogo={CINCO.slice(0, 2)} />);
    expect(nombresDestacados()).toHaveLength(2);
    expect(contenedor.querySelector(".mas-estilos")).toBeNull();
    expect(contenedor.querySelector("dialog")).toBeNull();
  });

  it("con el catálogo real aparece «Más estilos (N)» con N = todos los estilos", () => {
    montar(<GaleriaEstilos elegido={CATALOGO_ESTILOS[0]!.id} onElegir={() => undefined} />);
    expect(nombresDestacados()).toHaveLength(2);
    expect(contenedor.querySelector(".mas-estilos")?.textContent).toContain(`Más estilos (${CATALOGO_ESTILOS.length})`);
  });

  it("con más estilos: 2 destacadas + «Más estilos (5)», y la elegida en la galería queda a la vista", () => {
    montar(<GaleriaEstilos elegido="d" onElegir={() => undefined} catalogo={CINCO} />);
    expect(nombresDestacados()).toEqual(["Estilo a", "Estilo d"]);
    expect(contenedor.querySelector(".mas-estilos")?.textContent).toContain("Más estilos (5)");
  });

  it("filtra por tono y elegir en la galería avisa el id", () => {
    const onElegir = vi.fn();
    montar(<GaleriaEstilos elegido="a" onElegir={onElegir} catalogo={CINCO} />);
    const chips = [...contenedor.querySelectorAll<HTMLButtonElement>(".chip-tono")];
    expect(chips.map((c) => c.textContent)).toEqual(["Todos", "Enérgico", "Elegante", "Minimal"]);
    act(() => chips[2]!.click()); // Elegante
    const enGaleria = () => [...contenedor.querySelectorAll(".galeria-estilos-grilla .estilo-reel-nombre")].map((n) => n.textContent);
    expect(enGaleria()).toEqual(["Estilo c", "Estilo e"]);
    expect(chips[2]!.getAttribute("aria-pressed")).toBe("true");
    act(() => contenedor.querySelector<HTMLInputElement>(".galeria-estilos-grilla input")!.click());
    expect(onElegir).toHaveBeenCalledWith("c");
  });
});
