// La voz de Kira en el estudio: momento → pose y frase, estable por run, y fiel a su hoja de estilo (docs/kira.md).
import { describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { FRASES_KIRA, vozDeKira } from "./kiraVoz.ts";

// Estado mínimo: el último evento aplicado es `tipo` (lo que mira ultimoEvento).
const conEvento = (tipo: string, extra: Partial<Record<string, unknown>> = {}) =>
  ({ ultimoSeq: 5, runId: "run-1", agentes: { revisor: { seq: 5, tipo } }, final: null, plantilla: null, ...extra }) as unknown as Estado;

describe("vozDeKira", () => {
  it("calla antes del primer evento", () => {
    expect(vozDeKira({ ultimoSeq: 0, agentes: {}, final: null, plantilla: null } as unknown as Estado, "es")).toBeNull();
  });

  it("verifica con la lupa, duda ante un hallazgo y sella lo aprobado", () => {
    expect(vozDeKira(conEvento("verificacion_fidelidad"), "es")?.pose).toBe("lupa");
    expect(vozDeKira(conEvento("hallazgo_abierto"), "es")?.pose).toBe("duda");
    expect(vozDeKira(conEvento("run_finalizada", { final: { estado_final: "aprobada" } }), "es")?.pose).toBe("sello");
    expect(vozDeKira(conEvento("run_finalizada", { final: { estado_final: "aprobada_sin_visto_bueno" } }), "es")?.pose).toBe("duda");
    expect(vozDeKira(conEvento("run_finalizada", { final: { estado_final: "aprobada_con_advertencias" } }), "es")?.pose).toBe("senala");
    expect(vozDeKira(conEvento("run_finalizada", { final: { estado_final: "requiere_humano" } }), "es")?.pose).toBe("duda");
  });

  it("la misma ejecución dice siempre la misma frase, en el idioma pedido", () => {
    const a = vozDeKira(conEvento("verificacion_fidelidad"), "es")?.texto;
    expect(vozDeKira(conEvento("verificacion_fidelidad"), "es")?.texto).toBe(a);
    expect(vozDeKira(conEvento("verificacion_fidelidad"), "pt-BR")?.texto).toMatch(/fonte/);
  });

  it("con «Sin mascota» calla también en el estudio", () => {
    expect(vozDeKira(conEvento("verificacion_fidelidad", { plantilla: { plantilla_id: "x", mascota: false } }), "es")).toBeNull();
  });

  it("cada frase cumple su estilo: corta, un «!» como mucho, sin emojis, y los dos idiomas a la par", () => {
    for (const frases of FRASES_KIRA) {
      expect(frases.es.length).toBe(frases["pt-BR"].length);
      for (const f of [...frases.es, ...frases["pt-BR"]]) {
        expect(f.length).toBeLessThanOrEqual(70);
        expect((f.match(/!/g) ?? []).length).toBeLessThanOrEqual(1);
        expect(f).not.toMatch(/\p{Extended_Pictographic}/u);
      }
    }
  });
});
