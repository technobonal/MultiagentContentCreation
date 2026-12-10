import { describe, expect, it } from "vitest";
import type { Etapa, PuntoTendencia } from "./api.ts";
import { nombreEtapa, repartoTokens, tokensPorAgente } from "./tokens.ts";

function etapa(tokens: number, tokens_cache?: number): Etapa {
  return { seg: 1, tokens, llamadas: 1, espera_cupo_seg: 0, ...(tokens_cache === undefined ? {} : { tokens_cache }) };
}

function run(etapas: Record<string, Etapa>): PuntoTendencia {
  return { etapas } as unknown as PuntoTendencia;
}

describe("tokensPorAgente", () => {
  it("promedia por carrusel medido, ordena y calcula el % de caché", () => {
    const r = tokensPorAgente([
      run({ redactor: etapa(1000, 600), revisor: etapa(400, 0) }),
      run({ redactor: etapa(3000, 1400), estratega: etapa(200, 0) }),
      run({}), // sin medir: no cuenta
    ]);
    expect(r.runs).toBe(2);
    expect(r.filas.map((f) => f.etapa)).toEqual(["redactor", "revisor", "estratega"]);
    expect(r.filas[0]).toMatchObject({ promedio: 2000, cache: 1000, anchoNuevos: 0.5, anchoCache: 0.5 });
    expect(r.promedio).toBe(2300);
    expect(r.fraccionCache).toBeCloseTo(2000 / 4600);
  });

  it("sin caché medido devuelve null y omite etapas sin tokens", () => {
    const r = tokensPorAgente([run({ redactor: etapa(500), director_arte: etapa(0) })]);
    expect(r.fraccionCache).toBeNull();
    expect(r.filas.map((f) => f.etapa)).toEqual(["redactor"]);
  });

  it("sin runs medidos queda vacío", () => {
    expect(tokensPorAgente([])).toEqual({ runs: 0, promedio: 0, fraccionCache: null, filas: [], reparto: null });
  });

  it("nombra las etapas conocidas y las nuevas", () => {
    expect(nombreEtapa("director_arte")).toBe("Director de arte");
    expect(nombreEtapa("otra_cosa")).toBe("Otra cosa");
  });
});

describe("repartoTokens", () => {
  it("separa la primera pasada de las correcciones y salta los runs viejos", () => {
    const revisor: Etapa = { ...etapa(5000), tokens_primera: 3000 };
    const r = repartoTokens([
      run({ estratega: etapa(500), redactor: etapa(1500), revisor, corrector: etapa(1000) }),
      run({ redactor: etapa(9999) }), // sin tokens_primera: no entra
    ]);
    expect(r).toEqual({ runs: 1, primera: 5000, correcciones: 3000, fraccionCorrecciones: 3000 / 8000 });
  });

  it("sin runs con la primera revisión aparte devuelve null", () => {
    expect(repartoTokens([run({ revisor: etapa(100) })])).toBeNull();
  });
});
