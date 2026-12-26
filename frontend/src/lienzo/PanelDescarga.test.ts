// P1 · Tests de la descarga: cuándo se ofrece y qué se muestra si el servidor no puede armarla.
import { describe, expect, it, vi } from "vitest";
import { DESTINOS, DESTINOS_POSTER, descargar, esExportable, nombreArchivo } from "./PanelDescarga.tsx";

describe("PanelDescarga", () => {
  it("solo se ofrece con el carrusel aprobado (las mismas reglas que el backend)", () => {
    expect(esExportable("aprobada")).toBe(true);
    expect(esExportable("aprobada_con_advertencias")).toBe(true);
    expect(esExportable("aprobada_sin_visto_bueno")).toBe(true);
    expect(esExportable("rechazada")).toBe(false);
    expect(esExportable("requiere_humano")).toBe(false);
    expect(esExportable(undefined)).toBe(false);
  });

  it("muestra el motivo del servidor o uno claro sin conexión", async () => {
    const conflicto = vi.fn(async () => ({ ok: false, status: 409, json: async () => ({ detail: "Apruébalo primero." }) }) as Response);
    expect(await descargar("run_1", "zip", "x.zip", conflicto)).toBe("Apruébalo primero.");
    expect(conflicto).toHaveBeenCalledWith("/api/runs/run_1/exportar?formato=zip");
    const roto = vi.fn(async () => ({ ok: false, status: 502, json: async () => Promise.reject(new Error("x")) }) as unknown as Response);
    expect(await descargar("run_1", "pdf", "x.pdf", roto)).toBe("El servidor respondió 502.");
    expect(await descargar("run_1", "pdf", "x.pdf", vi.fn(async () => Promise.reject(new Error("red"))))).toBe("No hay conexión con el servidor.");
  });
});

describe("destinos de publicación", () => {
  it("Instagram recibe imágenes (ZIP) y LinkedIn un documento (PDF), con el nombre de la red en el archivo", () => {
    const [ig, li] = DESTINOS;
    expect([ig?.id, ig?.formato, li?.id, li?.formato]).toEqual(["instagram", "zip", "linkedin", "pdf"]);
    expect(nombreArchivo("run_1", li!)).toBe("carrusel-run_1-linkedin.pdf");
  });

  it("el póster baja como PNG para redes, PDF 4:5 y PDF A4 para imprimir, con nombres de póster", () => {
    expect(DESTINOS_POSTER.map((d) => d.formato)).toEqual(["png", "pdf", "pdf_a4"]);
    expect(DESTINOS_POSTER.map((d) => nombreArchivo("run_1", d, true))).toEqual([
      "poster-run_1.png",
      "poster-run_1.pdf",
      "poster-run_1-a4.pdf",
    ]);
  });
});
