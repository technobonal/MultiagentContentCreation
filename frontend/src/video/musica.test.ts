import { describe, expect, it } from "vitest";
import type { Guion } from "@video/guion";
import { PISTAS } from "@video/sonido/biblioteca";
import { animosDisponibles, conMusica, describirPista, pistaElegida, pistasDe, SUGERIDA } from "./musica.ts";
import scrum from "../../../contracts/video/examples/valido_scrum.json";

const base = scrum as unknown as Guion;

describe("elegir la música del video", () => {
  it("cada estilo sugiere una pista que existe; null es «Sin música»", () => {
    for (const [estilo, id] of Object.entries(SUGERIDA)) {
      expect(pistaElegida(undefined, estilo as Guion["estilo"])?.id).toBe(id);
    }
    expect(pistaElegida(null, "poster_plano")).toBeNull();
    expect(pistaElegida("sambarama", "poster_plano")?.id).toBe("sambarama");
    expect(pistaElegida("no-existe", "poster_plano")).toBeNull();
  });

  it("todas las pistas caen en un ánimo conocido", () => {
    const total = animosDisponibles().reduce((s, a) => s + pistasDe(a.id).length, 0);
    expect(total).toBe(PISTAS.length);
  });

  it("conMusica pone o saca la pista sin tocar las escenas", () => {
    const pista = pistaElegida("funky-pop", "poster_plano");
    const con = conMusica(base, pista);
    expect(con.musica).toEqual({ pista: "funky-pop" });
    expect(con.escenas).toBe(base.escenas);
    expect("musica" in conMusica(con, null)).toBe(false);
  });

  it("describe la pista con su ánimo y su tempo medido", () => {
    expect(describirPista(pistaElegida("funky-pop", "poster_plano")!)).toMatch(/^Funky Pop · Energía · 12\d BPM$/);
  });
});
