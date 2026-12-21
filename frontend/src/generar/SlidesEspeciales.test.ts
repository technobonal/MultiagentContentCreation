import { describe, expect, it } from "vitest";
import { resumenEfecto, resumenSlides } from "./SlidesEspeciales.tsx";

describe("resúmenes de las tarjetas plegadas", () => {
  it("dicen lo elegido sin abrirlas", () => {
    expect(resumenSlides(["dato", "comparacion", "lista"])).toBe("Los 3");
    expect(resumenSlides(["lista", "dato"])).toBe("Dato gigante, Lista");
    expect(resumenSlides([])).toBe("Ninguno");
    expect(resumenEfecto("bloque3d")).toBe("Bloque 3D");
    expect(resumenEfecto(undefined)).toBe("Automático");
  });
});
