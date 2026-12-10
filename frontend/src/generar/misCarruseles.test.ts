import { describe, expect, it } from "vitest";
import { estadoCarrusel, nombreFuente, pedirMisCarruseles, textoRespaldo } from "./misCarruseles.ts";
import type { Carrusel } from "./misCarruseles.ts";

const base: Carrusel = {
  run_id: "run_abc12345", fecha: "2026-12-10T10:00:00-03:00", fuente: "guia.md", plantilla_id: "lista",
  estado: "aprobada", respaldadas: 5, totales: 6,
};

describe("misCarruseles", () => {
  it("nombra los estados conocidos y los nuevos", () => {
    expect(estadoCarrusel("esperando_decision")).toEqual({ texto: "Espera tu decisión", tono: "accion" });
    expect(estadoCarrusel("fallida").tono).toBe("error");
    expect(estadoCarrusel("otro_estado").texto).toBe("Otro estado");
  });

  it("quita la extensión de la fuente", () => {
    expect(nombreFuente("guia-docker.md")).toBe("guia-docker");
    expect(nombreFuente("")).toBe("Sin fuente");
  });

  it("solo muestra el respaldo si se midió", () => {
    expect(textoRespaldo(base)).toBe("5 de 6 frases respaldadas");
    expect(textoRespaldo({ ...base, respaldadas: null, totales: null })).toBeNull();
    expect(textoRespaldo({ ...base, totales: 0 })).toBeNull();
  });

  it("devuelve la lista o null si el servidor falla", async () => {
    const ok = (async () => new Response(JSON.stringify({ carruseles: [base] }))) as unknown as typeof fetch;
    const falla = (async () => new Response("", { status: 401 })) as unknown as typeof fetch;
    expect(await pedirMisCarruseles(ok)).toEqual([base]);
    expect(await pedirMisCarruseles(falla)).toBeNull();
  });
});
