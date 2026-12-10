// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Foto } from "./api.ts";
import { FotosDelCarrusel } from "./FotosDelCarrusel.tsx";
import { HUECOS_POR_DEFECTO } from "./tiraFotos.ts";
import type { FotosPorSlide } from "./tiraFotos.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const foto = (nombre: string): Foto => ({ nombre, bytes: 10, ancho: 800, alto: 600 });
const A = foto("a.jpg");
const B = foto("b.jpg");
let tira: FotosPorSlide = {};

function Banco({ iniciales, inicial = {} }: { iniciales: Foto[]; inicial?: FotosPorSlide }) {
  const [fotos, setFotos] = useState(iniciales);
  const [porSlide, setPorSlide] = useState<FotosPorSlide>(inicial);
  tira = porSlide;
  return (
    <FotosDelCarrusel
      huecos={HUECOS_POR_DEFECTO}
      porSlide={porSlide}
      onPorSlide={setPorSlide}
      fotos={fotos}
      setFotos={setFotos}
      delPdf
      ocupado={false}
    />
  );
}

function montar(iniciales: Foto[], inicial?: FotosPorSlide) {
  const div = document.createElement("div");
  document.body.appendChild(div);
  act(() => createRoot(div).render(<Banco iniciales={iniciales} inicial={inicial} />));
  return div;
}

const clic = (el: Element | null | undefined) => act(() => (el as HTMLElement).click());
const huecos = (div: Element) => div.querySelectorAll(".tira-marco");
const deBiblioteca = (div: Element, nombre: string) =>
  [...div.querySelectorAll(".biblioteca-foto")].find((b) => b.getAttribute("title")?.startsWith(nombre));
const cursorEn = (div: Element) => [...huecos(div)].findIndex((h) => h.getAttribute("aria-current") === "step") + 1;

afterEach(() => {
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

describe("FotosDelCarrusel (cursor de llenado)", () => {
  it("un toque por foto: llena el hueco marcado y el cursor avanza", () => {
    const div = montar([A, B]);
    expect(cursorEn(div)).toBe(1);
    clic(deBiblioteca(div, "a.jpg"));
    clic(deBiblioteca(div, "b.jpg"));
    expect(tira).toEqual({ 1: "a.jpg", 2: "b.jpg" });
    expect(cursorEn(div)).toBe(3);
  });

  it("cambiar: tocar el hueco y después la nueva; × quita y deja el cursor ahí", () => {
    const div = montar([A, B], { 1: "a.jpg" });
    clic(huecos(div)[0]);
    clic(deBiblioteca(div, "b.jpg"));
    expect(tira).toEqual({ 1: "b.jpg" });
    clic(div.querySelector(".tira-quitar"));
    expect(tira).toEqual({});
    expect(cursorEn(div)).toBe(1);
  });

  it("autocompletar llena los vacíos con las fotos sin usar", () => {
    const div = montar([A, B], { 2: "a.jpg" });
    clic([...div.querySelectorAll("button")].find((b) => b.textContent?.includes("Autocompletar")));
    expect(tira).toEqual({ 1: "b.jpg", 2: "a.jpg" });
  });

  it("subir va al hueco marcado", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(A), { status: 201 })));
    const div = montar([]);
    clic(huecos(div)[2]);
    const input = div.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", {
      value: [new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" })],
      configurable: true,
    });
    await act(async () => {
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(tira).toEqual({ 3: "a.jpg" });
  });
});
