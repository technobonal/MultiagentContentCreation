// Tests de reporte: ordena lo que ya decidió el servidor (estado final, sello, veredictos); no recalcula nada.
import { describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { armarReporte } from "./reporte.ts";

const cita = (fragmento: string) => ({ fragmento, inicio: 0, fin: fragmento.length });

function estado(cambios: Partial<Record<string, unknown>> = {}): Estado {
  return {
    runId: "run_abc",
    run: { idioma_salida: "es", fuente: { tipo: "documento", atribucion: "Informe X", licencia: "CC BY 4.0" } },
    final: { estado_final: "aprobada_sin_visto_bueno", fact_ledger_ref: "x", sello: { afirmaciones_respaldadas: 3, afirmaciones_totales: 4 } },
    decision: { seq: 40, comentario: "Listo", excepcion: { motivo: "La cifra la confirmó el cliente", slides_en_rojo: [2] } },
    lienzo: {
      textos: {
        2: { titulo: "Dos", cuerpo: "A. B" },
        1: { titulo: "Uno", subtitulo: "Sub" },
        6: { fuente_atribucion: "Informe X" },
      },
    },
    ledger: {
      a2: (() => {
        const e = { seq: 9, slide: 2, afirmacion: "B", clasificacion: "factual", veredicto: "no_respaldada", cita: null, motivo: "" };
        return { actual: e, historial: [e] };
      })(),
      // a1: la primera ronda verificó el slide 1 y la re-revisión reusó el id para el slide 2.
      a1: {
        actual: { seq: 8, slide: 2, afirmacion: "A", clasificacion: "factual", veredicto: "respaldada", cita: cita("A literal"), motivo: "" },
        historial: [
          { seq: 3, slide: 1, afirmacion: "Uno", clasificacion: "factual", veredicto: "respaldada", cita: cita("uno"), motivo: "" },
          { seq: 5, slide: 2, afirmacion: "Texto ya corregido", clasificacion: "factual", veredicto: "contradice", cita: null, motivo: "" },
          { seq: 8, slide: 2, afirmacion: "A", clasificacion: "factual", veredicto: "respaldada", cita: cita("A literal"), motivo: "" },
        ],
      },
    },
    hallazgos: {
      h2: { hallazgo_id: "h2", estado: "abierto", slide: 2, abiertoEnSeq: 20, gravedad: "mayor", explicacion: "No está en la fuente" },
      h1: { hallazgo_id: "h1", estado: "corregido", slide: 1, abiertoEnSeq: 10, gravedad: "menor", explicacion: "Largo" },
    },
    ...cambios,
  } as unknown as Estado;
}

describe("armarReporte", () => {
  it("sin run terminado no hay reporte", () => {
    expect(armarReporte(estado({ final: null }))).toBeNull();
  });

  it("cabecera: estado legible, sello, fuente con licencia y la decisión con su excepción", () => {
    const r = armarReporte(estado())!;
    expect(r.estado).toBe("Aprobada sin visto bueno (con excepción)");
    expect(r.sello).toBe("3 de 4 afirmaciones respaldadas por la fuente");
    expect(r.fuente).toBe("Informe X (CC BY 4.0)");
    expect(r.decision).toBe("Aprobada con excepción: La cifra la confirmó el cliente · Comentario: Listo");
  });

  it("slides en orden, sin el de solo campos calculados; solo afirmaciones vigentes, por seq y con su cita literal", () => {
    const r = armarReporte(estado())!;
    expect(r.slides.map((s) => s.slide)).toEqual([1, 2]);
    expect(r.slides[0]!.textos).toEqual(["Uno", "Sub"]);
    expect(r.slides[0]!.afirmaciones.map((a) => a.afirmacion)).toEqual(["Uno"]); // sale del historial, no de `actual`
    expect(r.slides[1]!.afirmaciones.map((a) => a.afirmacion)).not.toContain("Texto ya corregido");
    expect(r.slides[1]!.afirmaciones).toEqual([
      { afirmacion: "A", veredicto: "Respaldada", ok: true, cita: "A literal" },
      { afirmacion: "B", veredicto: "No respaldada", ok: false, cita: null },
    ]);
  });

  it("hallazgos en el orden en que se abrieron, marcando los que siguen abiertos; un rechazo se lee como tal", () => {
    const r = armarReporte(estado({ decision: { seq: 40, rechazo: { decision: "rechazada", motivo: "Tono" } } }))!;
    expect(r.hallazgos.map((h) => [h.slide, h.abierto])).toEqual([[1, false], [2, true]]);
    expect(r.decision).toBe("Rechazada: Tono");
  });
});
