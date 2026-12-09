import { describe, expect, it } from "vitest";
import { miembroDesde, nombrePais, PAISES } from "./cuentaApi";

describe("cuentaApi", () => {
  it("nombra los países en el idioma de la interfaz", () => {
    expect(nombrePais("AR")).toBe("Argentina");
    expect(nombrePais("BR", "pt-BR")).toBe("Brasil");
    expect(PAISES.slice(0, 2)).toEqual(["AR", "BR"]);
  });

  it("dice desde cuándo es miembro", () => {
    expect(miembroDesde(Date.UTC(2026, 11, 9) / 1000)).toMatch(/^Miembro desde diciembre de 2026$/);
  });
});
