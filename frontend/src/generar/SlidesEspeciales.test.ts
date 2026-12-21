import { describe, expect, it } from "vitest";
import { resumenOpciones } from "./SlidesEspeciales.tsx";

describe("resumenOpciones", () => {
  it("dice lo elegido sin abrir el desplegable", () => {
    expect(resumenOpciones(["dato", "lista"], "auto")).toBe("2 slides extra · título automático");
    expect(resumenOpciones(["dato"], "bloque3d")).toBe("1 slide extra · título bloque 3d");
    expect(resumenOpciones([], "ninguno")).toBe("sin slides extra · título sin efecto");
  });
});
