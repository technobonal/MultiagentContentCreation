// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { RetocarDiseno } from "./RetocarDiseno.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ficha = { id: "poster_promo_4x5", efectos: [{ id: "lava", nombre: "Lava" }, { id: "neon", nombre: "Neón" }], variantes: [] };
vi.mock("../generar/api.ts", () => ({ pedirPlantillas: async () => ({ ok: true, datos: [ficha] }) }));
afterEach(() => vi.clearAllMocks());

it("un póster aprobado deja cambiar sus letras, y habla de póster", async () => {
  const onCambiar = vi.fn();
  const caja = document.createElement("div");
  const raiz = createRoot(caja);
  await act(async () => raiz.render(<RetocarDiseno pieza="póster" plantillaId={ficha.id} efecto="lava" variante={null} error={null} onCambiar={onCambiar} />));
  expect(caja.querySelector("summary")!.textContent).toBe("Letras del pósterLava");
  expect(caja.textContent).not.toMatch(/carrusel|Colores/); // sin paletas no hay tarjeta de colores
  const opciones = [...caja.querySelectorAll<HTMLInputElement>("input")];
  expect(opciones).toHaveLength(3); // los dos del diseño y «Sin efecto»
  await act(async () => opciones[1]!.click());
  expect(onCambiar).toHaveBeenCalledWith({ efecto: "neon" });
  await act(async () => raiz.unmount());
});
