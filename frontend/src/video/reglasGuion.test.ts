import { describe, expect, it } from "vitest";
import type { Guion } from "@video/guion";
import { cargarGrabacion } from "../lib/grabacion.ts";
import { validarGuion } from "../lib/validar.ts";
import { crearEstadoInicial, reducirTodos } from "../timeline/reducer.ts";
import { guionDesdeEstado } from "./guionDesdeEstado.ts";
import { numeroEscrito, reglasGuion } from "./reglasGuion.ts";

// Los mismos ejemplos que recorre contracts/validate.py: paridad entre Python y TypeScript.
const ejemplos = import.meta.glob("../../../contracts/video/examples/*.json", { eager: true, import: "default" }) as Record<
  string,
  Record<string, unknown>
>;

function errores(dato: Record<string, unknown>): string[] {
  const { $comment: _comentario, ...guion } = dato;
  const forma = validarGuion(guion);
  if (!forma.ok) return forma.errores.map((e) => `${e.ruta}: ${e.mensaje}`);
  return reglasGuion(guion as unknown as Guion);
}

describe("ejemplos de contracts/video/examples", () => {
  const nombres = Object.keys(ejemplos);
  it("hay ejemplos válidos e inválidos", () => {
    expect(nombres.some((n) => n.includes("/valido_"))).toBe(true);
    expect(nombres.some((n) => n.includes("/invalido_"))).toBe(true);
  });
  for (const [ruta, dato] of Object.entries(ejemplos)) {
    const nombre = ruta.split("/").at(-1)!;
    it(nombre, () => {
      if (nombre.startsWith("valido_")) expect(errores(dato)).toEqual([]);
      else expect(errores(dato).length).toBeGreaterThan(0);
    });
  }
});

describe("numeroEscrito", () => {
  it("escribe enteros sin decimales y decimales con punto o coma", () => {
    expect(numeroEscrito(15)).toEqual(["15"]);
    expect(numeroEscrito(2.5)).toEqual(["2.5", "2,5"]);
  });
});

describe("guionDesdeEstado cumple el contrato", () => {
  it("el guion armado desde la grabación b5 pasa el esquema y las reglas cruzadas", () => {
    const estado = reducirTodos(crearEstadoInicial(), cargarGrabacion("b5_cifra_inventada").eventos);
    for (const estilo of ["poster_plano", "tipografia_cinetica"] as const) {
      const guion = guionDesdeEstado(estado, estilo)!;
      expect(errores(guion as unknown as Record<string, unknown>)).toEqual([]);
    }
  });
});
