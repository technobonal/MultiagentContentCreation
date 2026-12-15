// S3 · El video va a la par de la música: cada corte cae sobre un compás, con cualquier pista de la biblioteca.
import { describe, expect, it } from "vitest";
import { CUADROS_TRANSICION, FPS, type Guion } from "@video/guion";
import { PISTAS } from "@video/sonido/biblioteca";
import { entradasDePalabras } from "@video/sonido/pulso";
import { cuadrosMinimos, MIN_SEGUNDOS, planDeVideo, planSinMusica } from "@video/sonido/sincronia";
import scrum from "../../../contracts/video/examples/valido_scrum.json";

const base = scrum as unknown as Guion;
const conPista = (pista: string): Guion => ({ ...base, musica: { pista } });
// Distancia (en cuadros) de un cuadro del video al golpe más cercano de la pista.
const aGolpe = (cuadro: number, golpes: number[], inicio: number) =>
  Math.min(...golpes.map((g) => Math.abs((cuadro + inicio) / FPS - g) * FPS));

describe("sincronía con la música", () => {
  it("sin música las escenas duran lo que dice el guion (como antes)", () => {
    const plan = planDeVideo(base);
    const esperado = base.escenas.reduce((s, e) => s + Math.round(e.segundos * FPS), 0) - CUADROS_TRANSICION * (base.escenas.length - 1);
    expect(plan.total).toBe(esperado);
    expect(plan.pista).toBeUndefined();
    expect(planDeVideo(conPista("no-existe"))).toEqual(planSinMusica(base));
  });

  it.each(PISTAS.map((p) => [p.id, p] as const))("%s: cada corte y el final caen a menos de 1 cuadro de un golpe", (id, pista) => {
    const plan = planDeVideo(conPista(id));
    expect(plan.pista?.id).toBe(id);
    for (const cuadro of [...plan.llegadas.slice(1), plan.total]) {
      expect(aGolpe(cuadro, pista.golpes, plan.inicioMusica)).toBeLessThan(1);
    }
    // Ninguna escena queda menos de MIN_SEGUNDOS a la vista y el video no pasa de 60 s.
    const vista = [...plan.llegadas.slice(1), plan.total].map((l, i) => l - (plan.llegadas[i] ?? 0));
    expect(Math.min(...vista)).toBeGreaterThanOrEqual(MIN_SEGUNDOS * FPS);
    expect(plan.total).toBeLessThanOrEqual(60 * FPS);
    // Las duraciones cierran con TransitionSeries: la suma menos los solapes da el total.
    expect(plan.cuadros.reduce((s, c) => s + c, 0) - CUADROS_TRANSICION * (plan.cuadros.length - 1)).toBe(plan.total);
    // El video no se aleja mucho de lo que pedía el guion (como mucho medio compás por corte).
    expect(Math.abs(plan.total - planSinMusica(base).total)).toBeLessThanOrEqual(2 * FPS);
  });

  it("las palabras entran sobre el golpe y sus subdivisiones", () => {
    const golpes = [10, 25, 40, 55, 70, 85, 100];
    // c5-8b: todas entran en 40 cuadros (antes 75), así el texto completo se lee en una escena corta.
    expect(entradasDePalabras(golpes, 3, 8, 5)).toEqual([10, 25, 40]); // pocas palabras: una por golpe
    expect(entradasDePalabras(golpes, 4, 8, 5)).toEqual([10, 18, 25, 33]); // más: medio golpe
    expect(entradasDePalabras(golpes, 9, 8, 5)).toEqual([10, 14, 18, 21, 25, 29, 33, 36, 40]); // muchas: cuarto de golpe
    expect(entradasDePalabras([], 3, 8, 5)).toEqual([8, 13, 18]); // sin música, como siempre
  });

  it("run_69c410a8: una escena nunca se corta antes de que su texto termine de entrar y se lea", () => {
    // Título largo con 1,5 s pedidos (lo que da la velocidad de lectura) y un cierre: antes el corte llegaba a medio título.
    const titulo = "Tu derecho a la salud empieza con información clara y verificada";
    const guion: Guion = {
      ...base,
      escenas: [
        { tipo: "portada", texto: titulo, segundos: 1.5 },
        { tipo: "cierre", texto: "Guardalo para después", segundos: 2.5 },
      ],
    };
    expect(cuadrosMinimos("Hola")).toBeLessThanOrEqual(2 * FPS); // un texto corto sigue siendo rápido
    expect(cuadrosMinimos(titulo)).toBeGreaterThan(2.5 * FPS);
    for (const plan of [planDeVideo(guion), ...PISTAS.map((p) => planDeVideo({ ...guion, musica: { pista: p.id } }))]) {
      const vista = [...plan.llegadas.slice(1), plan.total].map((l, i) => l - (plan.llegadas[i] ?? 0));
      expect(vista[0]).toBeGreaterThanOrEqual(cuadrosMinimos(titulo));
      expect(vista[1]).toBeGreaterThanOrEqual(cuadrosMinimos("Guardalo para después"));
    }
  });
});
