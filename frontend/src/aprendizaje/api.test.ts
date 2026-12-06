import { describe, expect, it } from "vitest";
import { decidirLeccion, filtrosAQuery, pedirAprendizaje } from "./api.ts";
import type { Aprendizaje } from "./api.ts";

const VACIO: Aprendizaje = {
  filtros: { aplicados: {}, disponibles: { fuentes: [], plantillas: [], agentes: [], desde: null, hasta: null } },
  resumen: {
    runs: 0, hallazgos: 0, corregidos: 0, abiertos: 0, tasa_correccion: null, citas_descartadas: 0,
    citas_por_causa: {}, afirmaciones_respaldadas: 0, afirmaciones_totales: 0, decisiones: {}, estados_finales: {},
    runs_medidos: 0, tokens_promedio: null, seg_promedio_hasta_aprobacion: null, espera_cupo_promedio_seg: null,
  },
  por_agente: [], repetidos: [], tendencia: [], hallazgos: [],
  lecciones: { tope_por_agente: 5, pendientes: [], aprobadas: [], descartadas: [] },
};

function respuesta(status: number, cuerpo: unknown): typeof fetch {
  return (async () => new Response(JSON.stringify(cuerpo), { status })) as typeof fetch;
}

describe("filtrosAQuery", () => {
  it("solo manda los filtros con valor", () => {
    expect(filtrosAQuery({})).toBe("");
    expect(filtrosAQuery({ fuente: "  ", agente: "redactor", desde: "2026-12-01" })).toBe(
      "?agente=redactor&desde=2026-12-01",
    );
  });
});

describe("pedirAprendizaje", () => {
  it("devuelve los datos y pide la URL con los filtros", async () => {
    let url = "";
    const llamar = (async (u: string) => {
      url = u;
      return new Response(JSON.stringify(VACIO), { status: 200 });
    }) as unknown as typeof fetch;
    const r = await pedirAprendizaje({ plantilla: "geo" }, llamar);
    expect(r).toEqual({ ok: true, datos: VACIO });
    expect(url).toBe("/api/aprendizaje?plantilla=geo");
  });

  it("un 422 muestra los motivos del backend", async () => {
    const r = await pedirAprendizaje({}, respuesta(422, { motivos: ["«desde» debe ser una fecha AAAA-MM-DD."] }));
    expect(r).toEqual({ ok: false, error: "«desde» debe ser una fecha AAAA-MM-DD." });
  });

  it("sin conexión, error de servidor o formato raro: un error claro, nunca una excepción", async () => {
    const caido = (async () => {
      throw new TypeError("fetch failed");
    }) as typeof fetch;
    expect((await pedirAprendizaje({}, caido)).ok).toBe(false);
    expect(await pedirAprendizaje({}, respuesta(500, {}))).toEqual({ ok: false, error: "El servidor respondió 500." });
    const raro = await pedirAprendizaje({}, respuesta(200, { resumen: {} }));
    expect(raro).toEqual({ ok: false, error: "La respuesta del servidor no tiene el formato esperado." });
  });
});

describe("decidirLeccion (M3.6b)", () => {
  const leccion = { agente: "redactor", texto: "No inventes", origen: "r1", fecha: "f", estado: "candidata", evidencia: "2 runs" };
  it("manda la lección con el estado elegido", async () => {
    let cuerpo = "";
    const llamar = (async (_u: string, init?: RequestInit) => {
      cuerpo = String(init?.body);
      return new Response("{}", { status: 200 });
    }) as typeof fetch;
    expect(await decidirLeccion(leccion, "aprobada", llamar)).toEqual({ ok: true });
    expect(JSON.parse(cuerpo)).toMatchObject({ agente: "redactor", texto: "No inventes", estado: "aprobada" });
  });
  it("un 409 trae el motivo del backend (tope de aprobadas)", async () => {
    const llamar = (async () =>
      new Response(JSON.stringify({ motivos: ["Ya tiene 5 aprobadas."] }), { status: 409 })) as typeof fetch;
    expect(await decidirLeccion(leccion, "aprobada", llamar)).toEqual({ ok: false, error: "Ya tiene 5 aprobadas." });
  });
  it("sin conexión, un texto claro", async () => {
    const llamar = (async () => {
      throw new Error("x");
    }) as typeof fetch;
    expect(await decidirLeccion(leccion, "descartada", llamar)).toEqual({ ok: false, error: "No se pudo conectar con el servidor." });
  });
});
