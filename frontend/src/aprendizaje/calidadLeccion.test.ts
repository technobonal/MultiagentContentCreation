import { describe, expect, it } from "vitest";
import { avisoLeccion, EJEMPLO_LECCION } from "./calidadLeccion.ts";

describe("avisoLeccion", () => {
  // Textos reales de backend/datos/lecciones.json (2026-12-09).
  it("marca un hallazgo copiado de una pieza", () => {
    expect(avisoLeccion("Problema abierto (bloqueante): Liberdade para moldar seu tempo La fuente no contiene esa frase")).toMatch(/copiado/);
  });

  it("marca una opinión", () => {
    expect(avisoLeccion("me parece bien la cita")).toMatch(/opinión/);
    expect(avisoLeccion("me parecen buena las citas")).toMatch(/opinión/);
    expect(avisoLeccion("me parecio buena la cita")).toMatch(/opinión/);
    expect(avisoLeccion("Contenido correcto; paráfrasis fiel de la fuente, cita no literal")).toMatch(/opinión/);
  });

  it("marca un texto muy corto", () => {
    expect(avisoLeccion("Revisar mejor")).toMatch(/corta/);
  });

  it("no marca una lección real", () => {
    expect(avisoLeccion(EJEMPLO_LECCION)).toBeNull();
    expect(avisoLeccion("No agregues datos, lugares ni detalles que la fuente no dice: si un dato no está en los fragmentos, no lo escribas.")).toBeNull();
    expect(avisoLeccion("No repitas la misma estructura de frase ni las mismas palabras entre slides.")).toBeNull();
  });
});
