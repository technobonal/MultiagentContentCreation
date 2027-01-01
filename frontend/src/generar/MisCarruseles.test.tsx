// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MisCarruseles } from "./MisCarruseles.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const fila = (run_id: string, estado: string, fuente = "guia.pdf") =>
  ({ run_id, estado, fuente, fecha: "2026-12-10T10:00:00-03:00", plantilla_id: "x", respaldadas: null, totales: null });
const reel = { pieza: "reel", titulo: "Mi video", publicacion: null, eventos: [], ajustes: {} };

const DOS = [fila("run_a", "aprobada"), fila("run_b", "esperando_decision")];

async function montar(props: Partial<Parameters<typeof MisCarruseles>[0]> = {}, lista = DOS) {
  vi.stubGlobal("IntersectionObserver", undefined); // sin observador, cada tarjeta pide su portada al montar
  vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(JSON.stringify(
    url === "/api/runs" ? { carruseles: lista }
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

  it("UF3: borrar pregunta antes y saca solo esa pieza", async () => {
    const caja = await montar();
    const pedidos = () => vi.mocked(fetch).mock.calls.filter(([, init]) => init?.method === "DELETE").map(([url]) => url);
    await act(async () => boton(caja, "Borrar").click());
    expect(pedidos()).toEqual([]);
    await act(async () => boton(caja, "No").click());
    await act(async () => boton(caja, "Borrar").click());
    await act(async () => {
      boton(caja, "Sí, borrar").click();
      await new Promise((r) => setTimeout(r, 10));
    });
    expect(pedidos()).toEqual(["/api/runs/run_b"]); // la que espera una decisión va primero
    expect(caja.querySelectorAll(".pieza-tarjeta")).toHaveLength(1);
  });

  it("UF3: una que se genera se cancela; una rechazada se intenta de nuevo", async () => {
    const caja = await montar({}, [fila("run_c", "en_curso"), fila("run_d", "rechazada")]);
    const filas = [...caja.querySelectorAll(".pieza-acciones")].map((f) => [...f.querySelectorAll("button")].map((b) => b.textContent));
    expect(filas).toEqual([["Cancelar"], ["Reintentar", "Borrar"]]);
  });

  it("UF3: avisa cuando termina la que se estaba generando", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    try {
      const lista = [fila("run_c", "en_curso")];
      const onAbrir = vi.fn();
      const caja = await montar({ onAbrir }, lista);
      expect(caja.querySelector(".pieza-lista")).toBeNull();
      lista[0] = fila("run_c", "esperando_decision");
      await act(async () => {
        vi.advanceTimersByTime(8_000);
        await new Promise((r) => setTimeout(r, 10));
      });
      await act(async () => boton(caja, "Verla").click());
      expect(onAbrir).toHaveBeenCalledWith("run_c");
    } finally {
      vi.useRealTimers();
    }
  });
});
