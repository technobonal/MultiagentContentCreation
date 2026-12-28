// TL3 · El tamaño de letra de la pieza, también en su Reel.
import { describe, expect, it, vi } from "vitest";
import { tamanoQueEntra } from "@video/comun/texto";
import { tamanoConEfecto } from "@video/comun/TituloConEfecto";
import type { Guion } from "@video/guion";
import type { Estado } from "../timeline/types.ts";
import { conLetra } from "./guionDesdeEstado.ts";

vi.mock("@remotion/fonts", () => ({ loadFont: () => Promise.resolve() })); // sin tipografías reales

const CAJA = { ancho: 860, alto: 880, max: 124, min: 56 };
const texto = "Tu casa en Dubái";
const largo = "Los equipos que practican con simulacros cada tres meses responden más rápido y coordinan mejor con otros hospitales de la zona";

describe("tamaño de letra en el Reel", () => {
  it("el guion lleva el de la pieza; sin elección, no lleva ninguno", () => {
    const guion = { estilo: "zine", escenas: [] } as unknown as Guion;
    const con = (tamano_letra?: string) => ({ plantilla: { tamano_letra } }) as unknown as Estado;
    expect(conLetra(guion, con("grande")).tamano_letra).toBe("grande");
    expect(conLetra({ ...guion, tamano_letra: "grande" }, con())).not.toHaveProperty("tamano_letra");
  });

  it("grande crece y pequeña baja, sin efecto y con él", () => {
    for (const medir of [
      (e: Parameters<typeof tamanoQueEntra>[0]) => tamanoQueEntra(e, CAJA),
      (e: Parameters<typeof tamanoQueEntra>[0]) => tamanoConEfecto(e, "neon", 860, 880, 170, 56),
    ]) {
      const mediana = medir({ texto });
      expect(medir({ texto, talla: "grande" })).toBeGreaterThan(mediana * 1.1);
      expect(medir({ texto, talla: "pequena" })).toBeLessThan(mediana * 0.9);
      expect(medir({ texto, letra: 0.85 })).toBe(Math.floor(mediana * 0.85)); // la revisión previa al MP4 también achica
    }
  });

  it("un texto que ya llena su caja no crece, y la pequeña se sigue leyendo", () => {
    const caja = { ancho: 860, alto: 330, max: 124, min: 40 };
    expect(tamanoQueEntra({ texto: largo, talla: "grande" }, caja)).toBe(tamanoQueEntra({ texto: largo }, caja));
    expect(tamanoQueEntra({ texto, talla: "pequena" }, { ...caja, max: 44 })).toBe(40);
  });
});
