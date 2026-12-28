// @vitest-environment happy-dom
/** E2 · El estreno al aprobar: cuándo corresponde, qué dice y que descargar está a un toque. */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { cargarGrabacion } from "../lib/grabacion.ts";
import { crearEstadoInicial, reducirTodos } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { Estreno, mereceEstreno } from "./Estreno.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => void vi.unstubAllGlobals());

const estado = reducirTodos(crearEstadoInicial(), cargarGrabacion("ejemplo_huerta").eventos);
const con = (final: string, reel?: string) =>
  ({ ...estado, run: { ...estado.run, reel }, final: { ...estado.final, estado_final: final } }) as unknown as Estado;

it("se festeja lo aprobado con visto bueno; ni lo rechazado, ni «sin arreglar», ni el Reel solo", () => {
  expect(mereceEstreno(con("aprobada"))).toBe(true);
  expect(mereceEstreno(con("aprobada", "extra"))).toBe(true);
  expect(mereceEstreno(con("aprobada", "principal"))).toBe(false);
  expect(mereceEstreno(con("aprobada_sin_visto_bueno"))).toBe(false);
  expect(mereceEstreno(con("rechazada"))).toBe(false);
  expect(mereceEstreno(crearEstadoInicial())).toBe(false);
});

it("dice el sello real y descarga desde ahí; si falla, lo cuenta", async () => {
  const llamar = vi.fn(async (_url: string) => new Response(JSON.stringify({ detail: "No se pudo armar." }), { status: 500 }));
  vi.stubGlobal("fetch", llamar);
  const caja = document.createElement("div");
  document.body.append(caja);
  const raiz = createRoot(caja);
  await act(async () => raiz.render(<Estreno svg="<svg xmlns='http://www.w3.org/2000/svg'/>" estado={estado} runId="run_x" onCerrar={() => {}} />));
  expect(caja.textContent).toContain("¡Tu carrusel está listo!");
  expect(caja.textContent).toContain("4 de 4 datos respaldados");
  expect(caja.querySelectorAll(".estreno-pista .miniatura")).toHaveLength(6);
  await act(async () => caja.querySelector<HTMLButtonElement>(".estreno-acciones button")!.click());
  expect(llamar).toHaveBeenCalledWith("/api/runs/run_x/exportar?formato=zip");
  expect(caja.querySelector("[role=alert]")!.textContent).toBe("No se pudo armar.");
  act(() => raiz.unmount());
});
