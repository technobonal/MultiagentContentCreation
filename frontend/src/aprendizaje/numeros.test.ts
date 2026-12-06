import { describe, expect, it } from "vitest";
import type { PuntoTendencia, Resumen } from "./api.ts";
import { estadoCupo, heroe, nombreAgente, tarjetas, textoVariacion } from "./numeros.ts";

const BASE: Resumen = {
  runs: 4, hallazgos: 10, corregidos: 7, abiertos: 3, tasa_correccion: 0.7, citas_descartadas: 5,
  citas_por_causa: { recuperacion: 2, llm: 3 }, afirmaciones_respaldadas: 18, afirmaciones_totales: 24,
  decisiones: { aprobada: 2, rechazada: 1, sin_decision: 1 }, estados_finales: {},
  runs_medidos: 2, tokens_promedio: 29876.4, seg_promedio_hasta_aprobacion: 118.4, espera_cupo_promedio_seg: 51.6,
};

function por(r: Resumen) {
  return Object.fromEntries(tarjetas(r).map((t) => [t.id, t]));
}

describe("tarjetas", () => {
  it("arma valor y detalle de cada número clave", () => {
    const t = por(BASE);
    expect(t.runs?.valor).toBe("4");
    expect(t.runs?.detalle).toBe("2 aprobados · 1 rechazado · 1 sin decisión");
    expect(t.hallazgos?.detalle).toBe("3 quedaron abiertos");
    expect([t.correccion?.valor, t.correccion?.detalle]).toEqual(["70 %", "7 de 10 errores"]);
    expect(t.citas?.detalle).toBe("2 por la búsqueda · 3 del modelo");
    expect(heroe(BASE).valor).toBe("75 %");
    expect(heroe(BASE).detalle).toBe("18 de 24 afirmaciones con cita literal de la fuente");
    expect(t.tiempo?.valor).toBe("118 s");
    expect(t.tiempo?.detalle).toContain("52 s de espera de cupo");
  });

  it("sin datos muestra un guion y explica por qué, nunca 0 % ni NaN", () => {
    const t = por({
      ...BASE, hallazgos: 0, corregidos: 0, abiertos: 0, tasa_correccion: null, citas_descartadas: 1,
      citas_por_causa: {}, afirmaciones_totales: 0, afirmaciones_respaldadas: 0, decisiones: { sin_decision: 4 },
      runs_medidos: 0, tokens_promedio: null, seg_promedio_hasta_aprobacion: null, espera_cupo_promedio_seg: null,
    });
    expect(t.correccion?.valor).toBe("—");
    expect(heroe({ ...BASE, afirmaciones_totales: 0 }).valor).toBe("—");
    expect(t.tiempo?.valor).toBe("—");
    expect(t.tiempo?.detalle).toContain("Sin medir todavía");
    expect(t.citas?.detalle).toBe("Causa no registrada (runs anteriores)");
    expect(t.runs?.detalle).toBe("Ninguno tuvo una decisión tuya todavía");
    expect(JSON.stringify(tarjetas(BASE))).not.toContain("NaN");
  });
});

describe("nombreAgente", () => {
  it("traduce los identificadores y deja pasar los desconocidos", () => {
    expect(nombreAgente("director_arte")).toBe("Director de arte");
    expect(nombreAgente("otro")).toBe("otro");
  });
});

describe("textoVariacion", () => {
  it("lleva signo y unidad", () => {
    expect(textoVariacion(-2, "")).toBe("−2");
    expect(textoVariacion(0.05, "pp")).toBe("+5 pp");
    expect(textoVariacion(-18.4, "s")).toBe("−18 s");
    expect(textoVariacion(0, "")).toBe("±0");
  });
});

describe("estadoCupo", () => {
  const punto = (p: Partial<PuntoTendencia>) => ({ espera_cupo_seg: 0, ...p }) as PuntoTendencia;

  it("sin runs medidos no dice nada", () => {
    expect(estadoCupo([punto({ respaldo: null, llamadas: null })])).toBeNull();
  });

  it("mira el último run medido: principal, aviso por respaldo o corte del día", () => {
    expect(estadoCupo([punto({ respaldo: 1, llamadas: 20 })])?.tono).toBe("ok");
    const aviso = estadoCupo([punto({ respaldo: 0, llamadas: 20 }), punto({ respaldo: 12, llamadas: 27 })]);
    expect(aviso).toMatchObject({ tono: "aviso", texto: expect.stringContaining("12 de 27") });
    expect(estadoCupo([punto({ respaldo: 2, llamadas: 20, cortes_diarios: 1 })])?.texto).toMatch(/pará hasta mañana/);
    // Un run viejo sin medir al final no tapa al último medido.
    expect(estadoCupo([punto({ respaldo: 12, llamadas: 27 }), punto({ respaldo: null })])?.tono).toBe("aviso");
  });
});
