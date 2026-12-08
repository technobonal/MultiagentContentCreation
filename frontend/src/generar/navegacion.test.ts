import { describe, expect, it } from "vitest";
import { esCatalogo, hashDeRun, runDeHash } from "./navegacion.ts";

describe("navegación Crear ↔ Construcción", () => {
  it("lee el run de la dirección y vuelve a escribirla igual", () => {
    expect(runDeHash("#/run/run_3d43eee0")).toBe("run_3d43eee0");
    expect(runDeHash(hashDeRun("run_abc-1"))).toBe("run_abc-1");
  });

  it("sin run, o con algo que no es un id, es la pantalla «Crear»", () => {
    for (const h of ["", "#", "#/", "#/calidad", "#/run/", "#/run/<script>", "#/run/%E0%A4%A"]) {
      expect(runDeHash(h)).toBe("");
    }
    expect(hashDeRun("")).toBe("#/");
  });
});

describe("runDeExportar (P1)", () => {
  it("lee el run de la vista de exportación y nada más", async () => {
    const { runDeExportar } = await import("./navegacion.ts");
    expect(runDeExportar("#/exportar/run_3d43eee0")).toBe("run_3d43eee0");
    expect(runDeExportar("#/run/run_3d43eee0")).toBe("");
    expect(runDeExportar("#/exportar/../x")).toBe("");
  });
});

describe("runExiste (P2a)", () => {
  it("solo un 404 dice que no existe; sin red se asume que sí", async () => {
    const { runExiste } = await import("./navegacion.ts");
    const con = (status: number) => async () => ({ status }) as Response;
    expect(await runExiste("run_1", con(404))).toBe(false);
    expect(await runExiste("run_1", con(200))).toBe(true);
    expect(await runExiste("run_1", con(500))).toBe(true);
    expect(await runExiste("run_1", async () => Promise.reject(new Error("red")))).toBe(true);
  });
});

describe("esCatalogo (DS3)", () => {
  it("solo «#/catalogo» abre el catálogo", () => {
    expect(esCatalogo("#/catalogo")).toBe(true);
    expect(esCatalogo("#/")).toBe(false);
    expect(esCatalogo("#/run/run_x")).toBe(false);
    expect(esCatalogo("#/catalogo/otra")).toBe(false);
  });
});
