import { describe, expect, it } from "vitest";
import type { Informe } from "./aprobacion.ts";
import { mensajeDecision, motivoClaro, textoPlazo } from "./mensajeDecision.ts";

const SELLO = { afirmaciones_respaldadas: 9, afirmaciones_totales: 9 };
const informe = (rojos: Record<number, string[]>, extra: Partial<Informe> = {}): Informe => ({
  visto_bueno: Object.keys(rojos).length === 0,
  generales: [],
  slides: [1, 2, 3].map((n) => ({ slide: n, color: rojos[n] ? "rojo" : "verde", motivos: rojos[n] ?? [], avisos: [] })),
  ...extra,
});

describe("mensajeDecision", () => {
  it("en verde dice que está listo y por qué", () => {
    expect(mensajeDecision(informe({}), SELLO)).toMatchObject({ listo: true, titulo: "Listo para publicar", detalle: "Sus 9 datos tienen respaldo en tu documento.", pendientes: [] });
    expect(mensajeDecision(informe({}, { nada_que_verificar: true }), { afirmaciones_respaldadas: 0, afirmaciones_totales: 0 }).detalle).toContain("No tiene fechas");
  });

  it("en rojo nunca dice que está listo, aunque el sello sea 9 de 9: cuenta los arreglos", () => {
    const m = mensajeDecision(informe({ 3: ["Dibujo (texto cortado, «titulo»): El título no entra.", "otro"] }), SELLO);
    expect(m).toEqual({ listo: false, titulo: "Te falta 1 arreglo", detalle: "", pendientes: [{ slide: 3, porque: "El título no entra.", otros: 1 }] });
    expect(mensajeDecision(informe({ 1: ["a"], 2: ["b"] }), SELLO).titulo).toBe("Te faltan 2 arreglos");
  });

  it("sin rojos pero sin visto bueno, explica la causa general", () => {
    const m = mensajeDecision(informe({}, { visto_bueno: false, generales: ["No hay una fuente verificada."] }), SELLO);
    expect(m).toMatchObject({ listo: false, titulo: "Falta una comprobación", detalle: "No hay una fuente verificada." });
  });
});

describe("motivoClaro", () => {
  it.each([
    ["No verificada (sin cita literal de la fuente): «Hay 12 modos»", "No está en tu documento: «Hay 12 modos»"],
    ["Hallazgo h-3 (mayor): La cifra no coincide.", "La cifra no coincide."],
    ["Alerta del crítico visual (recorte): La cara: queda cortada.", "La cara: queda cortada."],
    ["Alerta del asesor: «X» — No lo dice (sugiere quitarla)", "«X» — No lo dice"],
    ["Su texto actual no tiene ningún veredicto del revisor.", "Este texto todavía no se comparó con tu documento."],
    ["Algo nuevo", "Algo nuevo"],
  ])("%s", (crudo, claro) => expect(motivoClaro(crudo)).toBe(claro));
});

describe("textoPlazo", () => {
  const ahora = new Date(2026, 11, 25, 18, 0);
  it("dice hoy, mañana o la fecha", () => {
    expect(textoPlazo(new Date(2026, 11, 25, 23, 5).toISOString(), ahora)).toContain("hasta hoy a las 23:05");
    expect(textoPlazo(new Date(2026, 11, 26, 18, 0).toISOString(), ahora)).toContain("hasta mañana a las 18:00");
    expect(textoPlazo(new Date(2026, 11, 28, 9, 0).toISOString(), ahora)).toContain("hasta el 28/12 a las 9:00");
  });
  it("sin plazo o con una fecha rota no dice nada", () => {
    expect([textoPlazo(null), textoPlazo(undefined), textoPlazo("x")]).toEqual([null, null, null]);
  });
});
