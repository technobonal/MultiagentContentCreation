import { describe, expect, it } from "vitest";
import type { Guion } from "@video/guion";
import { camposDelReel, conTextosNuevos } from "./textosDelReel.ts";

const TEXTOS = { 1: { titulo: "Domina Scrum" }, 2: { numero: "15", titulo: "minutos por día" }, 3: { titulo: "No sale en el Reel" }, 5: { cta: "Guarda esto" } };
const FOTO = { src: "/x", alt: "Sala" };
const GUION = {
  estilo: "zine", musica: { pista: "funky-pop" },
  escenas: [
    { tipo: "portada", texto: "Domina Scrum", destacar: "Scrum", imagen: FOTO, segundos: 3 },
    { tipo: "dato", texto: "15 minutos por día", destacar: "15 minutos", numero: 15, unidad: "min", imagen: FOTO, segundos: 3 },
    { tipo: "cierre", texto: "Guarda esto", segundos: 3 },
  ],
} as unknown as Guion;

it("camposDelReel: las frases de las escenas, en orden, con las dos partes del molde", () => {
  expect(camposDelReel(GUION, TEXTOS).map((c) => [c.slide, c.campo, c.nombre])).toEqual([
    [1, "titulo", "1 · Portada"], [2, "numero", "2 · Dato"], [2, "titulo", "2 · Dato"], [5, "cta", "3 · Cierre"],
  ]);
});

describe("conTextosNuevos", () => {
  const con = (cambio: object) => conTextosNuevos(GUION, TEXTOS, { ...TEXTOS, ...cambio });
  it("cambia solo la escena corregida y conserva foto y música", () => {
    const g = con({ 1: { titulo: "Aprende Scrum" } });
    expect(g.escenas[0]).toEqual({ ...GUION.escenas[0], texto: "Aprende Scrum" });
    expect(g.escenas.slice(1)).toEqual(GUION.escenas.slice(1));
    expect(g.musica).toEqual(GUION.musica);
  });
  it("si cambia la cifra, el número que cuenta también; si ya no hay, es una frase", () => {
    expect(con({ 2: { numero: "20", titulo: "minutos por día" } }).escenas[1]).toMatchObject({ tipo: "dato", numero: 20, imagen: FOTO });
    expect(con({ 2: { titulo: "Una reunión corta" } }).escenas[1]).toMatchObject({ tipo: "frase", texto: "Una reunión corta", imagen: FOTO });
  });
  it("lo destacado que ya no está se elige de nuevo, y un cierre muy largo usa el fijo", () => {
    expect(con({ 1: { titulo: "Trabaja mejor en equipo" } }).escenas[0]).toMatchObject({ destacar: "en equipo" });
    expect(con({ 5: { cta: "x".repeat(81) } }).escenas[2]!.texto).toBe("Guárdalo para después");
  });
});
