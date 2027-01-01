import { describe, expect, it } from "vitest";
import {
  acercar, avanceEscrito, avanceSintetico, conoDelHaz, franjasDeRenglon, mascaraEscrita, sueloDelTexto, FOTO_FIN_MS, objetivoLaser, palabraEnCurso, pisaAlguna, puntoPiloto, rolDePalabra, veloDeFoto, xEscaneo,
} from "./laser.ts";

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

describe("F2 · la foto se imprime antes de las palabras", () => {
  it("el láser apunta a la foto mientras se imprime y a la palabra apenas una empieza", () => {
    expect(objetivoLaser([0, 0], true, 100)).toBeNull(); // el Director todavía sube
    expect(objetivoLaser([0, 0], true, 625)).toEqual({ tipo: "foto", avance: 0.5 });
    expect(objetivoLaser([0.3, 0], true, 625)).toEqual({ tipo: "palabra", indice: 0 });
    expect(objetivoLaser([0, 0], false, 625)).toBeNull();
    expect(objetivoLaser([1, 1], true, 2000)).toBeNull();
  });
  it("el velo tapa toda la foto al llegar, se retira con el escaneo y sin foto no hay velo", () => {
    expect(veloDeFoto(true, 0)).toBe(1);
    expect(veloDeFoto(true, 625)).toBe(0.5);
    expect(veloDeFoto(true, FOTO_FIN_MS)).toBe(0);
    expect(veloDeFoto(false, 0)).toBe(0);
  });
});


describe("RV3 · el Director vuela con las letras", () => {
  it("cambia de rol con cada palabra y vuelve a empezar", () => {
    expect([0, 1, 2, 5, 6].map(rolDePalabra)).toEqual(["guion", "motion", "ritmo", "accesibilidad", "guion"]);
  });

  it("se para debajo de la palabra, sobre la línea de escaneo y dentro de la mesa", () => {
    const caja = { x: 100, y: 200, ancho: 200, alto: 40 };
    expect(puntoPiloto(caja, 0.5, 400, 700)).toEqual({ x: 200, y: 278 });
    expect(puntoPiloto({ ...caja, y: 660 }, 1, 320, 700)).toEqual({ x: 290, y: 670 }); // pegada al borde: no se sale
  });

  it("se acerca de a poco, sin saltar", () => {
    expect(acercar({ x: 0, y: 0 }, { x: 100, y: 50 }, 0.2)).toEqual({ x: 20, y: 10 });
  });
});

it("una palabra no se ve antes que el láser, y con foto espera a que termine de imprimirse", () => {
  expect(avanceEscrito(1, 0)).toBe(0); // el video ya la mostró, el láser todavía no pasó
  expect(avanceEscrito(0.2, 1)).toBe(0.2);
  expect(avanceEscrito(null, 0.6)).toBe(0.6);
  expect(avanceSintetico(0, 4, FOTO_FIN_MS, true)).toBe(0);
  expect(avanceSintetico(8, 9, 2500, true)).toBe(1); // termina antes del cambio de escena
});

it("destapar un renglón no asoma el siguiente: la franja llega hasta la mitad del camino", () => {
  const [a, b, c] = franjasDeRenglon([{ y: 0, alto: 100 }, { y: 0, alto: 100 }, { y: 90, alto: 100 }]);
  expect(a).toEqual([-30, 95]);
  expect(b).toEqual([-30, 95]);
  expect(c).toEqual([95, 220]);
});

it("el Director se para debajo de todo el bloque de texto, sin contar textos alejados", () => {
  const caja = (y: number) => ({ x: 0, y, ancho: 80, alto: 40 });
  expect(sueloDelTexto([caja(100), caja(145), caja(190), caja(500)], caja(100))).toBe(230);
  expect(sueloDelTexto([caja(100), caja(145)], caja(145))).toBe(185);
});

it("sin data-avance, las palabras entran en orden por tiempo", () => {
  expect(avanceSintetico(0, 4, 100)).toBe(0);
  expect(avanceSintetico(0, 4, 700)).toBeGreaterThan(0.5);
  expect(avanceSintetico(1, 4, 700)).toBe(0); // la segunda todavía espera
  expect(avanceSintetico(3, 4, 5000)).toBe(1);
});

it("la máscara deja ver solo las palabras que el láser ya escribió", () => {
  expect(mascaraEscrita([]).image).toContain("transparent"); // nada escrito: no se ve nada
  const m = mascaraEscrita([{ x: 0, y: 10, ancho: 50, alto: 20 }, { x: 60, y: 10, ancho: 12.5, alto: 20 }]);
  expect(m.image.split("), ").length).toBe(2);
  expect(m.position).toBe("0.0px 10.0px, 60.0px 10.0px");
  expect(m.size).toBe("50.0px 20.0px, 12.5px 20.0px");
});

it("el sello pisa un renglón solo si se superponen", () => {
  const sello = { x: 20, y: 400, ancho: 260, alto: 60 };
  expect(pisaAlguna(sello, [{ x: 40, y: 380, ancho: 100, alto: 30 }])).toBe(true);
  expect(pisaAlguna(sello, [{ x: 40, y: 360, ancho: 100, alto: 40 }])).toBe(false);
  expect(pisaAlguna(sello, [])).toBe(false);
});
