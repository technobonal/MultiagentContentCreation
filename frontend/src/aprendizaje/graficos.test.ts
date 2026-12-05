import { describe, expect, it } from "vitest";
import type { FilaAgente, PuntoTendencia, Resumen } from "./api.ts";
import {
  filasAgentes, lineaTendencia, nombreDimension, partesCitas, puntosSparkline, serie, SERIES, variacion,
} from "./graficos.ts";

function punto(extra: Partial<PuntoTendencia>): PuntoTendencia {
  return {
    run_id: "r", fecha: "2026-12-05T10:00:00-03:00", fuente: "f", plantilla_id: "p", estado_final: "aprobada",
    decision: "aprobada", hallazgos: 0, abiertos: 0, citas_descartadas: 0, citas_por_causa: {},
    afirmaciones_respaldadas: 0, afirmaciones_totales: 0, tokens: null, hasta_aprobacion_seg: null,
    espera_cupo_seg: null, etapas: {}, ...extra,
  };
}

describe("series y variación", () => {
  const t = [
    punto({ hallazgos: 10, abiertos: 4, afirmaciones_respaldadas: 6, afirmaciones_totales: 8 }),
    punto({ hallazgos: 6, abiertos: 1, afirmaciones_totales: 0, hasta_aprobacion_seg: 120 }),
    punto({ hallazgos: 4, abiertos: 0, afirmaciones_respaldadas: 9, afirmaciones_totales: 10, hasta_aprobacion_seg: 100 }),
  ];
  it("un run sin dato queda en null, no en 0", () => {
    expect(serie(t, SERIES.respaldo)).toEqual([0.75, null, 0.9]);
    expect(serie(t, SERIES.tiempo)).toEqual([null, 120, 100]);
    expect(serie(t, SERIES.correccion)).toEqual([0.6, 5 / 6, 1]);
  });
  it("la variación compara con el último run que tiene dato y dice si es mejor", () => {
    expect(variacion(serie(t, SERIES.errores), false)).toEqual({ valor: -2, mejor: true });
    expect(variacion(serie(t, SERIES.respaldo), true)?.mejor).toBe(true);
    expect(variacion([5], true)).toBeNull();
    expect(variacion([3, 3], true)).toEqual({ valor: 0, mejor: null });
  });
});

describe("puntosSparkline", () => {
  it("salta los huecos y no dibuja con menos de dos puntos", () => {
    const p = puntosSparkline([1, null, 3], 100, 20);
    expect(p).toHaveLength(2);
    expect(p[0]!.y).toBeGreaterThan(p[1]!.y); // más valor = más arriba
    expect(puntosSparkline([1], 100, 20)).toEqual([]);
    expect(puntosSparkline([2, 2], 100, 20).every((q) => q.y === 10)).toBe(true);
  });
});

describe("filasAgentes", () => {
  const fila = (agente: string, corregidos: number, abiertos: number, dims: Record<string, number>): FilaAgente => ({
    agente, hallazgos: corregidos + abiertos, corregidos, abiertos, rechazos: 0, por_dimension: dims, por_gravedad: {},
  });
  it("escala común al agente con más errores y su tipo de error principal", () => {
    const [a, b] = filasAgentes([fila("redactor", 6, 2, { fidelidad: 5, longitud: 3 }), fila("director_arte", 1, 1, {})]);
    expect([a!.nombre, a!.anchoCorregidos, a!.anchoAbiertos, a!.dimensionPrincipal]).toEqual(["Redactor", 0.75, 0.25, "fidelidad"]);
    expect([b!.anchoCorregidos + b!.anchoAbiertos, b!.dimensionPrincipal]).toEqual([0.25, null]);
    expect(nombreDimension("zona_segura")).toBe("zona segura");
  });
});

describe("partesCitas", () => {
  const r = { citas_por_causa: { llm: 3, recuperacion: 1 } } as unknown as Resumen;
  it("las partes en cero no se dibujan y la ranura de color sigue a la causa", () => {
    expect(partesCitas(r).map((p) => [p.id, p.fraccion, p.serie])).toEqual([["recuperacion", 0.25, 1], ["llm", 0.75, 2]]);
    expect(partesCitas({ citas_por_causa: {} } as unknown as Resumen)).toEqual([]);
  });
});

describe("lineaTendencia", () => {
  it("eje con números redondos y los runs sin dato sin punto", () => {
    const l = lineaTendencia([12, null, 7], 300, 120);
    expect(l.marcas.map((m) => m.valor)).toEqual([0, 10, 20]);
    expect(l.puntos.map((p) => p.indice)).toEqual([0, 2]);
    expect(l.puntos[0]!.y).toBeLessThan(l.base);
  });
});
