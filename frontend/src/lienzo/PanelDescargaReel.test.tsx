// @vitest-environment happy-dom
// c5-8d-1 · Con «Reel» solo, «Descargar para publicar» ofrece solo el Reel (sin el carrusel en PNG ni el PDF) y el
// texto para publicar es el de un video.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { PanelDescarga } from "./PanelDescarga.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
let contenedor: HTMLDivElement | null = null;

afterEach(() => {
  act(() => raiz?.unmount());
  contenedor?.remove();
  vi.unstubAllGlobals();
});

const estado = (reel?: "principal" | "extra") =>
  ({
    run: { idioma_salida: "es", reel, fuente: { tipo: "documento", atribucion: "Guía", licencia: "Uso interno" } },
    final: { estado_final: "aprobada" },
    lienzo: { textos: { 1: { titulo: "Gancho" }, 2: { cuerpo: "Un punto." }, 3: { cta: "Guardalo" } } },
  }) as unknown as Estado;

async function montar(e: Estado) {
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ estado: "render", pct: 10, principal: true }) }) as Response));
  contenedor = document.createElement("div");
  document.body.append(contenedor);
  raiz = createRoot(contenedor);
  await act(async () => raiz!.render(<PanelDescarga estado={e} runId="run_r" />));
  await act(async () => {});
}

describe("PanelDescarga · Reel solo", () => {
  it("ofrece solo el Reel y el texto de un video", async () => {
    await montar(estado("principal"));
    const texto = contenedor!.textContent ?? "";
    expect(texto).toContain("Reel");
    expect(texto).not.toContain("Carrusel · PNG");
    expect(texto).not.toContain("Documento · PDF");
    expect(texto).toContain("▶ Miralo hasta el final.");
    expect(texto).not.toContain("Desliza");
    expect(texto).toContain("Sale de los textos verificados del Reel");
  });

  it("con Carrusel + Reel siguen las descargas del carrusel", async () => {
    await montar(estado("extra"));
    expect(contenedor!.textContent).toContain("Carrusel · PNG");
  });
});
