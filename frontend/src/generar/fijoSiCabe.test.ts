import { describe, expect, it } from "vitest";
import { cabeEnVentana } from "./fijoSiCabe.ts";

describe("columna «Diseño» fija solo si entra", () => {
  it("entra si deja libre la barra del ▶ y el aire de arriba y abajo", () => {
    expect(cabeEnVentana(700, 900, 140)).toBe(true); // 700 + 32 + 140 = 872
    expect(cabeEnVentana(740, 900, 140)).toBe(false); // 912: fijarla escondería su final
  });

  it("en una ventana baja no se fija: baja con la página (un solo scroll)", () => {
    expect(cabeEnVentana(800, 768, 140)).toBe(false);
  });
});
