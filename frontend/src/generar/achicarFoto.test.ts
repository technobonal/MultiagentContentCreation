import { describe, expect, it } from "vitest";
import { BYTES_MAX, LADO_MAX, conTope, leerArchivo, medidaParaSubir, necesitaAchicar } from "./achicarFoto.ts";

describe("medidaParaSubir", () => {
  it("si entra, no se toca", () => {
    expect(medidaParaSubir(3_000_000, 4000, 3000)).toBeNull();
  });

  it("muy ancha: el lado mayor queda en LADO_MAX, sin deformar", () => {
    expect(medidaParaSubir(3_000_000, 8000, 6000)).toEqual({ ancho: LADO_MAX, alto: 3000 });
  });

  it("pesada pero chica de lado: se recomprime sin agrandar", () => {
    expect(medidaParaSubir(BYTES_MAX + 1, 3000, 2000)).toEqual({ ancho: 3000, alto: 2000 });
  });

  it("solo se procesa la que pasa el tope de peso (las de 2-9 MB suben directo)", () => {
    expect(necesitaAchicar(5 * 1024 * 1024)).toBe(false);
    expect(necesitaAchicar(BYTES_MAX + 1)).toBe(true);
  });

  it("leerArchivo: devuelve una copia en memoria, o null si el disco no la entrega a tiempo", async () => {
    const leida = await leerArchivo(new File(["hola"], "a.png", { type: "image/png" }));
    expect(leida?.name).toBe("a.png");
    expect(leida?.size).toBe(4);
    const colgada = { name: "nube.png", type: "image/png", arrayBuffer: () => new Promise(() => {}) } as unknown as File;
    expect(await leerArchivo(colgada, 10)).toBeNull();
    expect(await conTope(Promise.resolve(1), 10)).toBe(1);
  });
});
