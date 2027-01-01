// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { ElegirReel } from "./ReelAPedido.tsx";

vi.mock("./VistaDiseno.tsx", () => ({ default: () => null }));

const RUN = { idioma_salida: "es", fuente: { tipo: "documento", atribucion: "Guía", licencia: "uso_interno" } };
const poster = { ...crearEstadoInicial(), run: RUN } as unknown as Estado;
let caja: HTMLDivElement;
let raiz: Root;

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  caja = document.body.appendChild(document.createElement("div"));
  raiz = createRoot(caja);
  await act(async () => raiz.render(<ElegirReel runId="run_1" estado={poster} nombre="póster" inicial={null} onArmar={() => undefined} />));
});
afterEach(async () => {
  await act(async () => raiz.unmount());
  caja.remove();
  vi.unstubAllGlobals();
});

it("«Cambiar» abre las opciones de fotos y «Listo» las cierra", async () => {
  const linea = () => caja.querySelector<HTMLButtonElement>(".fotos-reel-linea")!;
  expect(linea().getAttribute("aria-expanded")).toBe("false");
  expect(caja.querySelector(".origen-fotos")).toBeNull();
  await act(async () => linea().click());
  expect(linea().textContent).toContain("Listo");
  expect(caja.querySelector(".origen-fotos")!.textContent).toContain("Tu póster no tiene fotos");
  await act(async () => linea().click());
  expect(caja.querySelector(".origen-fotos")).toBeNull();
});
