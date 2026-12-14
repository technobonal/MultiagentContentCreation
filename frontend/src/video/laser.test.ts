import { describe, expect, it } from "vitest";
import { conoDelHaz, palabraEnCurso, xEscaneo } from "./laser.ts";

describe("palabraEnCurso", () => {
  it("apunta a la última palabra que está entrando; ninguna si todas esperan o ya llegaron", () => {
    expect(palabraEnCurso([1, 1, 0.4, 0])).toBe(2);
    expect(palabraEnCurso([1, 0.5, 0.3, 0])).toBe(2);
    expect(palabraEnCurso([0, 0, 0])).toBeNull();
    expect(palabraEnCurso([1, 1, 1])).toBeNull();
    expect(palabraEnCurso([])).toBeNull();
  });
});

describe("conoDelHaz", () => {
  const caja = { x: 100, y: 100, ancho: 200, alto: 50 };
  it("desde abajo, el cono abraza la palabra por sus esquinas de abajo (las que más lo abren)", () => {
    const [o, a, b] = conoDelHaz({ x: 200, y: 400 }, caja);
    expect(o).toEqual({ x: 200, y: 400 });
    expect([a, b]).toEqual(expect.arrayContaining([{ x: 100, y: 150 }, { x: 300, y: 150 }]));
  });
  it("con la palabra a la izquierda (cerca de ±180°) no salta: usa las esquinas de arriba y abajo", () => {
    const [, a, b] = conoDelHaz({ x: 600, y: 125 }, caja);
    expect([a, b]).toEqual(expect.arrayContaining([{ x: 300, y: 100 }, { x: 300, y: 150 }]));
  });
});

describe("xEscaneo", () => {
  it("recorre la palabra con el avance y no se sale de ella", () => {
    const caja = { x: 10, y: 0, ancho: 100, alto: 20 };
    expect(xEscaneo(caja, 0.5)).toBe(60);
    expect(xEscaneo(caja, 1.4)).toBe(110);
    expect(xEscaneo(caja, -1)).toBe(10);
  });
});
