import { describe, expect, it } from "vitest";
import { ideasPara } from "./ideas.ts";

const carrusel = { fuente: "guia.pdf", pieza: "carrusel", publicacion: "tutorial" } as const;

describe("ideasPara", () => {
  it("propone primero los formatos que el documento no tiene y conserva el tipo de publicación", () => {
    const [poster, reel, ...resto] = ideasPara(carrusel, []);
    expect(poster).toMatchObject({ fuente: "guia.pdf", entrega: "poster" });
    expect(poster?.publicacion).toBeUndefined();
    expect(reel).toMatchObject({ entrega: "reel", publicacion: "tutorial" });
    expect(resto.every((i) => i.entrega === "carrusel")).toBe(true);
  });

  it("no repite lo que ya se hizo con ese documento, pero no cuenta lo de otros", () => {
    const hechas = [
      { fuente: "guia.pdf", pieza: "poster" }, { fuente: "otra.pdf", pieza: "reel" },
      { fuente: "guia.pdf", pieza: "carrusel", publicacion: "tips" },
    ] as const;
    const ideas = ideasPara(carrusel, hechas);
    expect(ideas[0]?.entrega).toBe("reel");
    expect(ideas.map((i) => i.publicacion)).not.toContain("tips");
  });

  it("de un póster propone el carrusel", () => {
    expect(ideasPara({ fuente: "a.md", pieza: "poster" }, []).map((i) => i.entrega).slice(0, 2)).toEqual(["reel", "carrusel"]);
  });
});
