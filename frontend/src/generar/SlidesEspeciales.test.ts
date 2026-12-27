import { describe, expect, it } from "vitest";
import { EFECTOS, efectosDe, resumenEfecto, resumenTamano } from "./SlidesEspeciales.tsx";

describe("resúmenes de las tarjetas plegadas", () => {
  it("dicen lo elegido sin abrirlas", () => {
    expect(resumenTamano()).toBe("Mediana + cifra gigante");
    expect(resumenTamano("grande", false)).toBe("Grande");
    expect(resumenEfecto("bloque3d")).toBe("Bloque 3D");
    expect(resumenEfecto(undefined)).toBe("Automático");
  });
});

describe("efectosDe", () => {
  it("ofrece solo los efectos del diseño, siempre con «Automático» y «Sin efecto»", () => {
    const ids = efectosDe({ efectos: [{ id: "peluche" }, { id: "aurora" }] }).map((e) => e.id);
    expect(ids).toEqual(["auto", "aurora", "peluche", "ninguno"]);
    expect(efectosDe(undefined)).toBe(EFECTOS);
  });
});
