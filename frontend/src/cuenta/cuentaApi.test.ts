import { describe, expect, it } from "vitest";
import { miembroDesde, nombrePais, PAISES, textoUso } from "./cuentaApi";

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

describe("textoUso", () => {
  it("dice cuánto usó y, al tope, cuándo se libera", () => {
    expect(textoUso({ usados: 3, cupo: 5, libera: 1 }).titulo).toBe("3 de 5 carruseles en las últimas 24 h");
    expect(textoUso({ usados: 3, cupo: 5, libera: 1 }).detalle).toBeNull();
    expect(textoUso({ usados: 5, cupo: 5, libera: 1_800_000_000 }).detalle).toMatch(/^Llegaste al límite.*a las \d{2}:\d{2}\.$/);
    expect(textoUso({ usados: 7, cupo: 0, libera: null }).titulo).toMatch(/sin límite/);
  });
});
