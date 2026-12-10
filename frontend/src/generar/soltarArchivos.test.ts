import { describe, expect, it } from "vitest";
import { ACEPTA, alternarFoto, clasificar, medidaFoto, repartir, textoRechazo } from "./soltarArchivos.ts";

describe("soltarArchivos", () => {
  it("clasifica por extensión, sin importar mayúsculas", () => {
    expect(clasificar("Informe.PDF")).toBe("fuente");
    expect(clasificar("notas.md")).toBe("fuente");
    expect(clasificar("equipo.JPEG")).toBe("foto");
    expect(clasificar("logo.png")).toBe("foto");
    expect(clasificar("video.mp4")).toBeNull();
    expect(clasificar("sin-extension")).toBeNull();
    expect(ACEPTA).toContain(".png");
  });

  it("reparte lo soltado y junta los rechazados", () => {
    const r = repartir([{ name: "a.pdf" }, { name: "b.jpg" }, { name: "c.exe" }, { name: "d.png" }]);
    expect(r.fuentes.map((f) => f.name)).toEqual(["a.pdf"]);
    expect(r.fotos.map((f) => f.name)).toEqual(["b.jpg", "d.png"]);
    expect(r.rechazados).toEqual(["c.exe"]);
  });

  it("explica el rechazo de uno o de varios", () => {
    expect(textoRechazo([])).toBeNull();
    expect(textoRechazo(["c.exe"])).toContain("«c.exe»");
    expect(textoRechazo(["a", "b"])).toContain("2 archivos");
  });

  it("describe la medida y la forma de la foto", () => {
    expect(medidaFoto(1080, 1350)).toBe("1080 × 1350 · vertical");
    expect(medidaFoto(1920, 1080)).toBe("1920 × 1080 · horizontal");
    expect(medidaFoto(1000, 990)).toBe("1000 × 990 · cuadrada");
  });
});

describe("alternarFoto", () => {
  it("agrega al final, quita reordenando y respeta el tope", () => {
    expect(alternarFoto(["a"], "b", 5)).toEqual(["a", "b"]);
    expect(alternarFoto(["a", "b", "c"], "a", 5)).toEqual(["b", "c"]);
    expect(alternarFoto(["a", "b"], "c", 2)).toEqual(["a", "b"]);
  });
});
