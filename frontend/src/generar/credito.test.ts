import { describe, expect, it } from "vitest";
import { creditoValido, OTRA, opcionLicencia, resumenCredito } from "./credito.ts";

describe("credito", () => {
  it("reconoce las licencias de la lista sin importar mayúsculas ni espacios", () => {
    expect(opcionLicencia("Uso interno")).toBe("Uso interno");
    expect(opcionLicencia("  cc by 4.0 ")).toBe("CC BY 4.0");
    expect(opcionLicencia("MIT")).toBe(OTRA);
    expect(opcionLicencia("")).toBe(OTRA);
  });

  it("valida autor y licencia con el mismo mínimo que el contrato", () => {
    expect(creditoValido("Ana", "CC0")).toBe(true);
    expect(creditoValido("A", "CC0")).toBe(false);
    expect(creditoValido("Ana", " ")).toBe(false);
  });

  it("resume en una línea y nombra lo que falta", () => {
    expect(resumenCredito(" guia docker ", "Uso interno")).toBe("guia docker · Uso interno");
    expect(resumenCredito("", "")).toBe("sin autor · sin licencia");
  });
});
