import { describe, expect, it } from "vitest";
import {
  HUECOS_POR_DEFECTO as H,
  autocompletar,
  llenar,
  siguienteVacio,
  depurar,
  imagenesDe,
  intercambiar,
  ponerEn,
  quitar,
  rotuloHueco,
  HUECOS_REEL,
  sinArchivo,
  slideDe,
  tocarFoto,
  urlsPorHueco,
} from "./tiraFotos.ts";

describe("tiraFotos", () => {
  it("tocar pone la foto en el primer hueco libre, o en el activo, y otra vez la saca", () => {
    let t = tocarFoto({}, "a.jpg", H, null);
    expect(t).toEqual({ 1: "a.jpg" });
    t = tocarFoto(t, "b.jpg", H, 3);
    expect(t).toEqual({ 1: "a.jpg", 3: "b.jpg" });
    t = tocarFoto(t, "c.jpg", H, null);
    expect(t).toEqual({ 1: "a.jpg", 2: "c.jpg", 3: "b.jpg" });
    expect(tocarFoto(t, "a.jpg", H, null)).toEqual({ 2: "c.jpg", 3: "b.jpg" });
    expect(slideDe(t, "b.jpg")).toBe(3);
  });

  it("con la tira llena no agrega; el activo reemplaza", () => {
    const llena = { 1: "a", 2: "b", 3: "c", 4: "d", 5: "e" };
    expect(tocarFoto(llena, "f", H, null)).toBe(llena);
    expect(tocarFoto(llena, "f", H, 2)).toEqual({ ...llena, 2: "f" });
  });

  it("quitar, borrar y depurar contra los huecos de la plantilla", () => {
    expect(quitar({ 1: "a", 2: "b" }, 1)).toEqual({ 2: "b" });
    expect(sinArchivo({ 1: "a", 2: "b" }, "b")).toEqual({ 1: "a" });
    expect(depurar({ 1: "a", 6: "b" }, H)).toEqual({ 1: "a" });
  });

  it("arma recursos.imagenes en orden de slide y las URLs por hueco", () => {
    expect(imagenesDe({ 3: "b.jpg", 1: "a.jpg" }, "Fotos propias")).toEqual([
      { archivo: "a.jpg", slide: 1, licencia: "Fotos propias" },
      { archivo: "b.jpg", slide: 3, licencia: "Fotos propias" },
    ]);
    expect(urlsPorHueco({ 2: "mi foto.png" }, H.slice(0, 3))).toEqual([null, "/api/fotos/mi%20foto.png?ancho=640", null]);
  });

  it("ponerEn reemplaza el hueco y mueve la foto si estaba en otro", () => {
    expect(ponerEn({ 1: "a", 3: "b" }, 1, "c")).toEqual({ 1: "c", 3: "b" });
    expect(ponerEn({ 1: "a", 3: "b" }, 2, "b")).toEqual({ 1: "a", 2: "b" });
  });

  it("intercambiar dos huecos, o mover a uno vacío", () => {
    expect(intercambiar({ 1: "a", 3: "b" }, 1, 3)).toEqual({ 1: "b", 3: "a" });
    expect(intercambiar({ 1: "a" }, 1, 4)).toEqual({ 4: "a" });
    expect(intercambiar({ 1: "a" }, 2, 1)).toEqual({ 1: "a" }); // desde un hueco vacío no pasa nada
  });

  it("cursor: siguiente hueco vacío dando la vuelta, null con la tira llena", () => {
    expect(siguienteVacio({}, H)).toBe(1);
    expect(siguienteVacio({ 1: "a", 2: "b" }, H)).toBe(3);
    expect(siguienteVacio({ 2: "b" }, H, 4)).toBe(5);
    expect(siguienteVacio({ 2: "b", 5: "e" }, H, 4)).toBe(1);
    expect(siguienteVacio({ 1: "a", 2: "b", 3: "c", 4: "d", 5: "e" }, H)).toBeNull();
  });

  it("llenar: pone, avanza el cursor y tocar la misma la saca", () => {
    expect(llenar({}, H, 1, "a")).toEqual({ tira: { 1: "a" }, cursor: 2 });
    expect(llenar({ 1: "a", 2: "b" }, H, 1, "c")).toEqual({ tira: { 1: "c", 2: "b" }, cursor: 3 }); // cambiar
    expect(llenar({ 1: "a" }, H, 3, "a")).toEqual({ tira: { 3: "a" }, cursor: 4 }); // mover (sigue hacia adelante)
    expect(llenar({ 1: "a" }, H, 1, "a")).toEqual({ tira: {}, cursor: 1 });
  });

  it("autocompletar llena los vacíos con las fotos sin usar, en orden", () => {
    expect(autocompletar({ 2: "b" }, H, ["a", "b", "c"])).toEqual({ 1: "a", 2: "b", 3: "c" });
  });

  it("rótulos cortos", () => {
    expect(H.map(rotuloHueco)).toEqual(["Portada", "Slide 2", "Slide 3", "Slide 4", expect.any(String)]);
    expect(HUECOS_REEL.map(rotuloHueco)).toEqual(["Portada", "Escena 2", "Escena 3"]); // c5-8f: nunca el cierre
  });
});
