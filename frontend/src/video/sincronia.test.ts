// S3 · El video va a la par de la música: cada corte cae sobre un compás, con cualquier pista de la biblioteca.
import { describe, expect, it } from "vitest";
import { CUADROS_TRANSICION, FPS, type Guion } from "@video/guion";
import { PISTAS } from "@video/sonido/biblioteca";
import { cifras, contarHasta, tamanoNumero, tamanoQueEntra } from "@video/comun/texto";
import { ventanaDePalabras } from "@video/medidas";
import { alGolpe, entradasDePalabras, ESPERA_MAX } from "@video/sonido/pulso";
import { cuadrosMinimos, MIN_SEGUNDOS, planDeVideo, planSinMusica } from "@video/sonido/sincronia";
import { estadoDelNumero } from "@video/qa/medir";
import { escenaDeTexto } from "./guionDesdeEstado.ts";
import scrum from "../../../contracts/video/examples/valido_scrum.json";

const base = scrum as unknown as Guion;
const conPista = (pista: string): Guion => ({ ...base, musica: { pista } });
// Distancia (en cuadros) de un cuadro del video al golpe más cercano de la pista.
const aGolpe = (cuadro: number, golpes: number[], inicio: number) =>
  Math.min(...golpes.map((g) => Math.abs((cuadro + inicio) / FPS - g) * FPS));

describe("sincronía con la música", () => {
  it("sin música las escenas duran lo que dice el guion, o lo justo para que el texto se lea", () => {
    const plan = planDeVideo(base);
    const esperado = base.escenas.reduce((s, e) => s + Math.round(e.segundos * FPS), 0) - CUADROS_TRANSICION * (base.escenas.length - 1);
    expect(plan.total).toBeGreaterThanOrEqual(esperado);
    expect(plan.total - esperado).toBeLessThanOrEqual(1.5 * FPS);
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
    // El video no se aleja mucho de lo que pedía el guion (redondeo de los cortes al compás, repartido en 4 escenas).
    expect(Math.abs(plan.total - planSinMusica(base).total)).toBeLessThanOrEqual(2.5 * FPS);
  });

  it("las palabras entran sobre el golpe y sus subdivisiones", () => {
    const golpes = [10, 25, 40, 55, 70, 85, 100];
    // c5-8b: todas entran en 40 cuadros (antes 75), así el texto completo se lee en una escena corta.
    expect(entradasDePalabras(golpes, 3, 8, 5)).toEqual([10, 18, 25]); // pocas palabras: medio golpe (una por golpe no dejaba tiempo de leer)
    expect(entradasDePalabras(golpes, 4, 8, 5)).toEqual([10, 18, 25, 33]); // más: medio golpe
    expect(entradasDePalabras(golpes, 9, 8, 5)).toEqual([10, 14, 18, 21, 25, 29, 33, 36, 40]); // muchas: cuarto de golpe
    expect(entradasDePalabras([], 3, 8, 5)).toEqual([8, 13, 18]); // sin música, como siempre
  });

  it("con una pista lenta o un texto largo, las palabras igual entran a tiempo", () => {
    const lentos = [0, 26, 52, 78, 104, 130, 156];
    expect(alGolpe(lentos, 30)).toBe(39); // el medio golpe, no 22 cuadros más tarde
    for (let c = 1; c < 100; c++) expect(alGolpe(lentos, c) - c).toBeLessThanOrEqual(ESPERA_MAX);
    for (const golpes of [lentos, []]) {
      for (const n of [1, 2, 5, 14, 36]) {
        const entradas = entradasDePalabras(golpes, n, 8, 5);
        expect(entradas).toHaveLength(n);
        expect(entradas.at(-1)! - entradas[0]!).toBeLessThanOrEqual(ventanaDePalabras(n));
      }
    }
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
      // La portada suma la transición de salida, que le tapa los últimos cuadros.
      expect(vista[0]).toBeGreaterThanOrEqual(cuadrosMinimos(titulo) + CUADROS_TRANSICION);
      expect(vista[1]).toBeGreaterThanOrEqual(cuadrosMinimos("Guardalo para después"));
    }
  });
});

describe("tamaños y números de las escenas", () => {
  it("la palabra más larga entra en una línea, aunque haya que bajar del mínimo", () => {
    const caja = { ancho: 840, alto: 880, max: 124, min: 56 };
    expect(tamanoQueEntra("Hola equipo", caja)).toBe(124);
    expect(tamanoQueEntra("Electroencefalografista interinstitucional", caja) * 0.62 * 23).toBeLessThanOrEqual(840);
    expect(tamanoNumero({ numero: 12500, texto: "Son 12500 km" }, 930, 560) * 0.62 * 5).toBeLessThanOrEqual(930);
  });

  it("el número termina en el valor exacto de la fuente: 4,5 no es 5", () => {
    expect(contarHasta(1, { numero: 4.5, texto: "Cerca de 4,5 millones" })).toBe("4,5");
    expect(contarHasta(1, { numero: 4.5, texto: "Cerca de 4.5 millones" })).toBe("4.5");
    expect(contarHasta(0.5, { numero: 45, texto: "Dura 45 minutos" })).toBe("23");
    expect(contarHasta(1, { numero: 1948, texto: "En 1948" })).toBe("1948");
  });

  it("los miles se leen y se cuentan como están escritos", () => {
    const valores = (t: string) => cifras(t).map((c) => c.valor);
    expect(valores("12.500 km, 2,050 pies, 1.250.000,5 y 4,5")).toEqual([12500, 2050, 1250000.5, 4.5]);
    expect(valores("El 0,125 y el 0.500")).toEqual([0.125, 0.5]);
    expect(valores("12 500 personas el 12.05.2024 a las 15.")).toEqual([15]); // con espacio es ambiguo; la fecha no cuenta
    const escena = { numero: 12500, texto: "Son 12.500 km" };
    expect(contarHasta(1, escena)).toBe("12.500");
    expect(contarHasta(0.5, escena)).toBe("6.250");
    expect(contarHasta(0.01, escena)).toBe("125");
    expect(escenaDeTexto("Son 12.500 km")).toMatchObject({ tipo: "dato", numero: 12500, destacar: "12.500" });
    expect(escenaDeTexto("Dura 15 minutos")).toMatchObject({ numero: 15, unidad: "min", destacar: "15 minutos" });
  });

  it("la letra achicada por la revisión achica el texto y el número", () => {
    const caja = { ancho: 840, alto: 880, max: 124, min: 56 };
    expect(tamanoQueEntra({ texto: "Hola equipo", letra: 0.5 }, caja)).toBe(62);
  });

  it("la revisión distingue un número tapado de un número falso", () => {
    const escena = { numero: 12500, texto: "Son 12.500 km" };
    expect(estadoDelNumero(escena, "12500SON12500KM", "12500SON12500KM")).toBe("bien");
    expect(estadoDelNumero(escena, "SON12500KM", "12500SON12500KM")).toBe("tapado");
    expect(estadoDelNumero(escena, "125SON12500KM", "125SON12500KM")).toBe("distinto");
    expect(estadoDelNumero({ ...escena, numero: 12 }, "12SON12500KM", "12SON12500KM")).toBe("distinto");
  });
});
