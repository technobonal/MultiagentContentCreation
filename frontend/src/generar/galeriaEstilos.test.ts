import { describe, expect, it } from "vitest";
import { CATALOGO_ESTILOS, type FichaEstilo } from "@video/estilos/catalogo";
import { estilosDestacados, filtrarPorTono, hayMasEstilos, ordenarPorPublicacion, tonosDisponibles } from "./galeriaEstilos.ts";
import { PUBLICACIONES, recomendada } from "./publicacion.ts";

// Catálogo de prueba con más estilos que los destacados (los ids no importan para la lógica).
const ficha = (id: string, tonos: FichaEstilo["tonos"]): FichaEstilo =>
  ({ id, nombre: id, descripcion: "", tonos }) as unknown as FichaEstilo;
const CINCO = [
  ficha("a", ["energico"]),
  ficha("b", ["minimal"]),
  ficha("c", ["elegante"]),
  ficha("d", ["energico", "corporativo"]),
  ficha("e", ["elegante"]),
];

describe("estilosDestacados", () => {
  it("muestra los primeros cuando el elegido está entre ellos", () => {
    expect(estilosDestacados(CINCO, "b", 2).map((f) => f.id)).toEqual(["a", "b"]);
  });
  it("el elegido en la galería ocupa el último lugar: siempre está a la vista", () => {
    expect(estilosDestacados(CINCO, "d", 2).map((f) => f.id)).toEqual(["a", "d"]);
    expect(estilosDestacados(CINCO, "e", 3).map((f) => f.id)).toEqual(["a", "b", "e"]);
  });
  it("un id desconocido no rompe: quedan los primeros", () => {
    expect(estilosDestacados(CINCO, "zzz", 2).map((f) => f.id)).toEqual(["a", "b"]);
  });
});

describe("tonos y filtro", () => {
  it("ofrece solo los tonos con estilos, en el orden fijo", () => {
    expect(tonosDisponibles(CINCO).map((t) => t.id)).toEqual(["energico", "elegante", "minimal", "corporativo"]);
    expect(tonosDisponibles(CINCO.slice(0, 2)).map((t) => t.id)).toEqual(["energico", "minimal"]);
  });
  it("filtra por tono y null devuelve todos", () => {
    expect(filtrarPorTono(CINCO, "elegante").map((f) => f.id)).toEqual(["c", "e"]);
    expect(filtrarPorTono(CINCO, null)).toHaveLength(5);
  });
});

describe("catálogo real", () => {
  it("R3: cada tipo de publicación recomienda al menos 2 estilos, y van primero", () => {
    for (const { id } of PUBLICACIONES) {
      const primeros = ordenarPorPublicacion(CATALOGO_ESTILOS, id).slice(0, 2);
      expect(primeros.every((f) => recomendada(f, id)), id).toBe(true);
    }
    expect(ordenarPorPublicacion(CATALOGO_ESTILOS, undefined)).toBe(CATALOGO_ESTILOS);
  });
  it("cada estilo tiene al menos un tono y con 2 estilos no hace falta la galería", () => {
    expect(CATALOGO_ESTILOS.every((f) => f.tonos.length > 0)).toBe(true);
    expect(hayMasEstilos(CINCO, 2)).toBe(true);
    expect(hayMasEstilos(CATALOGO_ESTILOS.slice(0, 2), 2)).toBe(false);
  });
});
