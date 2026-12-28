// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MisCarruseles } from "./MisCarruseles.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fila = (run_id: string, estado: string, fuente = "guia.pdf") =>
  ({ run_id, estado, fuente, fecha: "2026-12-10T10:00:00-03:00", plantilla_id: "x", respaldadas: null, totales: null });
const reel = { pieza: "reel", titulo: "Mi video", publicacion: null, eventos: [], ajustes: {} };

async function montar(props: Partial<Parameters<typeof MisCarruseles>[0]> = {}) {
  vi.stubGlobal("IntersectionObserver", undefined); // sin observador, cada tarjeta pide su portada al montar
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(
    url === "/api/runs" ? { carruseles: [fila("run_a", "aprobada"), fila("run_b", "esperando_decision")] }
      : url === "/api/fuentes" ? { fuentes: [{ nombre: "guia.pdf" }] } : reel))));
  const caja = document.body.appendChild(document.createElement("div"));
  await act(async () => {
    createRoot(caja).render(<MisCarruseles onAbrir={() => {}} onIdea={() => {}} {...props} />);
    await new Promise((r) => setTimeout(r, 20));
  });
  return caja;
}
const boton = (caja: HTMLElement, texto: string) => [...caja.querySelectorAll("button")].find((b) => b.textContent === texto)!;

afterEach(() => {
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("MisCarruseles", () => {
  it("pone primero la que espera una decisión, con su título y su tipo, y se abre con un toque", async () => {
    const onAbrir = vi.fn();
    const caja = await montar({ onAbrir });
    const tarjetas = [...caja.querySelectorAll<HTMLButtonElement>(".pieza-tarjeta")];
    expect(tarjetas[0]?.textContent).toContain("Espera tu decisión");
    expect(tarjetas[0]?.querySelector(".pieza-titulo")?.textContent).toBe("Mi video");
    expect(tarjetas[0]?.querySelector(".pieza-tipo")?.textContent).toBe("Reel");
    tarjetas[0]?.click();
    expect(onAbrir).toHaveBeenCalledWith("run_b");
  });

  it("propone una idea sobre la última aprobada, deja pasar a otra y no genera nada", async () => {
    const onIdea = vi.fn();
    const caja = await montar({ onIdea });
    expect(caja.querySelector(".idea-titulo")?.textContent).toBe("Hazlo póster");
    await act(async () => boton(caja, "Otra idea").click());
    expect(caja.querySelector(".idea-titulo")?.textContent).toBe("Cuéntalo en 6 slides");
    boton(caja, "Usar esta idea").click();
    expect(onIdea).toHaveBeenCalledWith({ fuente: "guia.pdf", entrega: "carrusel" });
  });
});
