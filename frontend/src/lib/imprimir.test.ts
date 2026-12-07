// Tests de imprimir: la marca en <body> existe solo mientras el diálogo de impresión está abierto.
import { describe, expect, it, vi } from "vitest";
import { imprimir } from "./imprimir.ts";

function ventanaFalsa() {
  const clases = new Set<string>();
  const oyentes: (() => void)[] = [];
  const marcasAlImprimir: string[][] = [];
  const ventana = {
    document: { body: { classList: { add: (c: string) => clases.add(c), remove: (c: string) => clases.delete(c) } } },
    addEventListener: (_: string, f: () => void) => oyentes.push(f),
    print: vi.fn(() => marcasAlImprimir.push([...clases])),
  };
  return { ventana: ventana as unknown as Window, clases, oyentes, marcasAlImprimir };
}

describe("imprimir", () => {
  it("marca qué se imprime durante el diálogo y la quita al cerrarlo", () => {
    const f = ventanaFalsa();
    imprimir("calidad", f.ventana);
    expect(f.marcasAlImprimir).toEqual([["imprimiendo-calidad"]]);
    f.oyentes.forEach((o) => o());
    expect([...f.clases]).toEqual([]);
  });

  it("el reporte del run usa su propia marca", () => {
    const f = ventanaFalsa();
    imprimir("reporte", f.ventana);
    expect(f.marcasAlImprimir).toEqual([["imprimiendo-reporte"]]);
  });
});
