import { describe, expect, it } from "vitest";
import { EFECTOS, efectosDe, moldesFaltantes, resumenEfecto, resumenSlides } from "./SlidesEspeciales.tsx";

describe("resúmenes de las tarjetas plegadas", () => {
  it("dicen lo elegido sin abrirlas", () => {
    expect(resumenSlides(["dato", "comparacion", "lista", "carta"])).toBe("Todos");
    expect(resumenSlides(["lista", "dato"])).toBe("Dato gigante, Lista");
    expect(resumenSlides([])).toBe("Ninguno");
    expect(resumenEfecto("bloque3d")).toBe("Bloque 3D");
    expect(resumenEfecto(undefined)).toBe("Automático");
  });
});

describe("slides extra que el diseño no tiene", () => {
  const oscuro = { id: "oscuro", moldes: [{ id: "dato" as const }, { id: "carta" as const }] };
  const manga = { id: "manga", moldes: [{ id: "dato" as const }] };
  it("avisa cuáles faltan y en qué diseños están", () => {
    expect(moldesFaltantes(["dato", "carta"], manga, [oscuro, manga])).toEqual([
      { molde: "carta", nombre: "Carta coleccionable", en: ["oscuro"] },
    ]);
    expect(moldesFaltantes(["dato", "carta"], oscuro, [oscuro, manga])).toEqual([]);
    expect(moldesFaltantes(["carta"], undefined, [oscuro])).toEqual([]); // «Automática»: no hay vista previa
  });
});

describe("efectosDe", () => {
  it("ofrece solo los efectos del diseño, siempre con «Automático» y «Sin efecto»", () => {
    const ids = efectosDe({ efectos: [{ id: "peluche" }, { id: "aurora" }] }).map((e) => e.id);
    expect(ids).toEqual(["auto", "aurora", "peluche", "ninguno"]);
    expect(efectosDe(undefined)).toBe(EFECTOS);
  });
});
