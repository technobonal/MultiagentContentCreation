// @vitest-environment happy-dom
// Pantalla de descarga · la fila del Reel que falló no queda sin salida: «↻ Reintentar» pide el reintento y la fila
// vuelve a preguntar cómo va (había dejado de hacerlo al ver el error).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilaReel } from "./FilaReel.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
let contenedor: HTMLDivElement | null = null;

afterEach(() => {
  act(() => raiz?.unmount());
  contenedor?.remove();
  raiz = null;
  contenedor = null;
});

const respuesta = (cuerpo: unknown, ok = true) => ({ ok, json: async () => cuerpo }) as Response;

async function montar(llamar: (url: string, init?: RequestInit) => Promise<Response>) {
  contenedor = document.createElement("div");
  document.body.append(contenedor);
  raiz = createRoot(contenedor);
  await act(async () => raiz!.render(<FilaReel runId="run_r" llamar={llamar} />));
  await act(async () => {}); // la primera consulta
}

describe("FilaReel · Reintentar", () => {
  it("con error ofrece «↻ Reintentar»; al tocarlo hace POST y vuelve a mostrar el progreso", async () => {
    let estado: unknown = { estado: "error", motivos: ["No se pudo renderizar el video."], reintentos: 3 };
    const llamar = vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        estado = { estado: "render", pct: 30, reintentos: 2 };
        return respuesta(estado);
      }
      return respuesta(estado);
    });
    await montar(llamar);
    expect(contenedor!.textContent).toContain("No se pudo renderizar el video.");
    const boton = contenedor!.querySelector("button")!;
    expect(boton.textContent).toBe("↻ Reintentar");

    await act(async () => boton.click());
    await act(async () => {});
    expect(llamar).toHaveBeenCalledWith("/api/runs/run_r/video/auto/reintentar", { method: "POST" });
    expect(contenedor!.textContent).toContain("Paso 2 de 2 · Preparando tu descarga · 30 %");
    expect(contenedor!.querySelector("button")).toBeNull();
  });

  it("sin intentos no ofrece el botón y si el servidor lo rechaza muestra el motivo", async () => {
    await montar(vi.fn(async () => respuesta({ estado: "error", motivos: ["x"], reintentos: 0 })));
    expect(contenedor!.querySelector("button")).toBeNull();
    expect(contenedor!.textContent).toContain("Ármalo en la pestaña «Video para Reels».");
    act(() => raiz?.unmount());
    contenedor?.remove();

    const llamar = vi.fn(async (_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? respuesta({ motivos: ["Ya se reintentó 3 veces. Prueba armarlo con el Director."] }, false)
        : respuesta({ estado: "error", motivos: ["x"], reintentos: 1 }),
    );
    await montar(llamar);
    await act(async () => contenedor!.querySelector("button")!.click());
    expect(contenedor!.querySelector('[role="alert"]')?.textContent).toMatch(/Ya se reintentó 3 veces/);
  });
});
