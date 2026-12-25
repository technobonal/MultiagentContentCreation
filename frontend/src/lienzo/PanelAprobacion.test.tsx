// @vitest-environment happy-dom
// UX1: un solo mensaje, y en rojo aprobar sin arreglar pide dos pasos y un motivo.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { PanelAprobacion } from "./PanelAprobacion.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
let caja: HTMLDivElement;

afterEach(() => {
  act(() => raiz?.unmount());
  caja.remove();
  vi.unstubAllGlobals();
});

const estado = (extra = {}) =>
  ({
    run: {}, revision: { sello: { afirmaciones_respaldadas: 9, afirmaciones_totales: 9 }, hallazgos_abiertos: 0 },
    decision: null, final: null, ediciones: [], asesor: null, revisionVisual: null, ultimoSeq: 1,
    lienzo: { textos: { 1: { titulo: "a" }, 2: { cuerpo: "b" } }, imagenes: {} }, ...extra,
  }) as unknown as Estado;

async function montar(e: Estado, rojo: boolean, onIrSlide = vi.fn()) {
  const slide = (n: number, r: boolean) => ({ slide: n, color: r ? "rojo" : "verde", motivos: r ? ["Hallazgo h-1 (mayor): La cifra no coincide."] : [], avisos: [] });
  const llamar = vi.fn(async (_url: string, _opciones?: RequestInit) =>
    new Response(JSON.stringify({ visto_bueno: !rojo, generales: [], slides: [slide(1, false), slide(2, rojo)] })));
  vi.stubGlobal("fetch", llamar);
  caja = document.createElement("div");
  document.body.append(caja);
  raiz = createRoot(caja);
  await act(async () => raiz!.render(<PanelAprobacion estado={e} runId="run_1" onIrSlide={onIrSlide} />));
  return { llamar, onIrSlide };
}

const boton = (texto: string) => [...caja.querySelectorAll("button")].find((b) => b.textContent?.includes(texto));

describe("PanelAprobacion", () => {
  it("en verde: listo y aprobar de un toque", async () => {
    await montar(estado(), false);
    expect(caja.textContent).toContain("Listo para publicar");
    expect(boton("Aprobar carrusel")?.disabled).toBe(false);
    expect(boton("sin arreglar")).toBeUndefined();
  });

  it("en rojo: el porqué con su «Arreglar», y aprobar así recién aparece al pedirlo y con motivo", async () => {
    const { onIrSlide, llamar } = await montar(estado(), true);
    expect(caja.textContent).toContain("Te falta 1 arreglo");
    expect(caja.textContent).toContain("La cifra no coincide.");
    expect(caja.textContent).not.toMatch(/Sello|visto bueno|Hallazgo/);
    act(() => boton("Arreglar")!.click());
    expect(onIrSlide).toHaveBeenCalledWith(2);
    expect(caja.querySelector(".barra-excepcion")).toBeNull();
    act(() => boton("Aprobar sin arreglar…")!.click());
    expect(caja.querySelector(".barra-excepcion")).not.toBeNull();
    expect(boton("Aprobar sin arreglar")?.disabled).toBe(true);
    expect(llamar.mock.calls.some(([u]) => u.includes("/aprobacion"))).toBe(false);
  });

  it("con el plazo vencido lo explica en vez de quedar en blanco", async () => {
    await montar(estado({ final: { estado_final: "requiere_humano" } }), false);
    expect(caja.textContent).toContain("Se venció el plazo");
  });
});
