// PO1-c5 (c5-6a) · El Reel en vivo: con qué estilo se arma, cuándo está para aprobar y qué dice la mesa.
import { describe, expect, it } from "vitest";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado, PayloadRunIniciada } from "../timeline/types.ts";
import { conLetra } from "./guionDesdeEstado.ts";
import type { Guion } from "@video/guion";
import {
  accionDelPaso, accionReel, citaDeEscena, escenasVerificadas, esperaHastaElPaso, estiloDelReel, PASO_ESCENA_MS, PRIMER_PASO_MS, reelArmandose, reelHasta, reelParaAprobar,
} from "./reelEnVivo.ts";

const RUN = {
  entrada_ref: "run_1", plataforma: "instagram", idioma_salida: "es", num_slides: 6, verificacion: "verificada",
  fuente: { tipo: "documento", atribucion: "Guía", licencia: "uso_interno" }, reel: "principal",
} as PayloadRunIniciada;

function estado(extra: Partial<Estado> = {}, run: Partial<PayloadRunIniciada> = {}): Estado {
  return { ...crearEstadoInicial(), run: { ...RUN, ...run }, ...extra } as Estado;
}

const ultimo = (tipo: string) => ({ ultimoSeq: 5, agentes: { sistema: { seq: 5, tipo } } }) as unknown as Partial<Estado>;

describe("reelEnVivo", () => {
  it("usa el estilo pedido (y uno por defecto en runs viejos)", () => {
    expect(estiloDelReel(estado({}, { reel_estilo: "poster_plano" }))).toBe("poster_plano");
    expect(estiloDelReel(estado())).toBe("tipografia_cinetica");
  });

  it("sin textos todavía, la mesa recibe un Reel vacío con la atribución de la fuente", () => {
    const r = reelArmandose(estado({}, { reel_estilo: "poster_plano" }));
    expect(r).toMatchObject({ estilo: "poster_plano", formato: "reel_9x16", atribucion: "Fuente: Guía", escenas: [] });
  });

  it("con textos, las escenas salen de lo que ya escribieron los agentes", () => {
    const lienzo = { ...crearEstadoInicial().lienzo, textos: { 1: { titulo: "Eventos de Scrum" } } };
    const r = reelArmandose(estado({ lienzo } as unknown as Partial<Estado>));
    expect(r.escenas[0]).toMatchObject({ tipo: "portada", texto: "Eventos de Scrum" });
  });

  it("c5-8a: las escenas del Director del Reel (portada, cuerpos, cta por slide) dan el mismo Reel", () => {
    const textos = {
      1: { titulo: "Scrum en 15 segundos" },
      2: { cuerpo: "El Daily dura 15 minutos" },
      3: { cuerpo: "Todo se basa en el empirismo" },
      4: { cta: "Guardalo para tu equipo" },
    };
    const lienzo = { ...crearEstadoInicial().lienzo, textos };
    const r = reelArmandose(estado({ lienzo } as unknown as Partial<Estado>, { pieza: "reel" }));
    expect(r.escenas.map((e) => [e.tipo, e.texto])).toEqual([
      ["portada", "Scrum en 15 segundos"],
      ["dato", "El Daily dura 15 minutos"],
      ["frase", "Todo se basa en el empirismo"],
      ["cierre", "Guardalo para tu equipo"],
    ]);
  });

  it("está para aprobar cuando el equipo pidió la aprobación", () => {
    expect(reelParaAprobar(estado())).toBe(false);
    expect(reelParaAprobar(estado({ revision: {} } as unknown as Partial<Estado>))).toBe(true);
  });

  it("el globo dice qué hace el equipo, y se calla con el run cerrado", () => {
    expect(accionReel(estado(ultimo("verificacion_fidelidad")))?.texto).toMatch(/fuente/);
    expect(accionReel(estado(ultimo("texto_propuesto")))?.texto).toMatch(/Escribiendo/);
    expect(accionReel(estado(ultimo("aprobacion_solicitada")))?.texto).toMatch(/aprobalo/);
    expect(accionReel(estado())).toBeNull();
    expect(accionReel(estado({ ...ultimo("run_finalizada"), final: { estado_final: "aprobada" } } as Partial<Estado>))).toBeNull();
  });
});

describe("conLetra: la letra del Reel, la misma regla que el backend", () => {
  const guion = { estilo: "zine", escenas: [] } as unknown as Guion;
  const plantilla = { plantilla: { efecto: "neon" } } as unknown as Partial<Estado>;

  it("sin pedido usa la de la pieza; sin ninguna, va sin efecto", () => {
    expect(conLetra(guion, estado(plantilla)).efecto).toBe("neon");
    expect(conLetra({ ...guion, efecto: "lava" }, estado())).not.toHaveProperty("efecto");
  });
  it("la pedida manda, con sus lugares, y «ninguno» la apaga", () => {
    expect(conLetra(guion, estado(plantilla, { reel_efecto: "peluche", reel_efecto_en: ["cifra"] }))).toMatchObject({ efecto: "peluche", efecto_en: ["cifra"] });
    expect(conLetra(guion, estado(plantilla, { reel_efecto: "ninguno" }))).not.toHaveProperty("efecto");
  });
});

describe("RV1 · la construcción a ritmo humano", () => {
  it("avanza una escena por paso aunque el equipo ya haya terminado, y después el estreno", () => {
    expect(esperaHastaElPaso(0, 5, true)).toBe(PRIMER_PASO_MS);
    expect(esperaHastaElPaso(3, 5, true)).toBe(PASO_ESCENA_MS);
    expect(esperaHastaElPaso(5, 5, true)).toBe(PASO_ESCENA_MS); // paso del estreno
    expect(esperaHastaElPaso(6, 5, true)).toBeNull();
  });

  it("si la mesa alcanzó al equipo, espera la escena que falta", () => {
    expect(esperaHastaElPaso(2, 2, false)).toBeNull();
    expect(esperaHastaElPaso(1, 2, false)).toBe(PASO_ESCENA_MS);
  });

  it("la mesa muestra solo las escenas que ya pasaron", () => {
    const reel = { estilo: "shonen", escenas: [1, 2, 3] } as unknown as Guion;
    expect(reelHasta(reel, 2).escenas).toEqual([1, 2]);
    expect(reelHasta(reel, 9).escenas).toEqual([1, 2, 3]);
  });

  it("el globo cuenta la escena que se arma y el cierre verificado", () => {
    expect(accionDelPaso(1, 5, true)?.texto).toBe("Armando la escena 2 de 5…");
    expect(accionDelPaso(5, 5, true)?.texto).toMatch(/verificado/);
    expect(accionDelPaso(1, 5, false)).toBeNull(); // el equipo sigue trabajando: el globo dice lo real
  });
});

describe("RV2 · el sello de cada escena", () => {
  const verif = (slide: number, veredicto: string, fragmento = "Dura 15 minutos, sin importar la duración del Sprint.") =>
    ({ actual: { slide, veredicto, cita: { fragmento, inicio: 0, fin: 1 } }, historial: [] });
  const conLedger = estado({ ledger: { a1: verif(2, "respaldada"), a2: verif(3, "no_respaldada"), a3: verif(4, "respaldada", "x ".repeat(60)) } } as unknown as Partial<Estado>);

  it("muestra la cita de la escena respaldada y nada en las otras", () => {
    expect(citaDeEscena(conLedger, 2)).toBe("Dura 15 minutos, sin importar la duración del Sprint.");
    expect(citaDeEscena(conLedger, 3)).toBeNull(); // no respaldada: sin sello
    expect(citaDeEscena(conLedger, 1)).toBeNull();
  });

  it("recorta las citas largas", () => {
    expect(citaDeEscena(conLedger, 4)!.length).toBeLessThanOrEqual(70);
    expect(citaDeEscena(conLedger, 4)!.endsWith("…")).toBe(true);
  });

  it("marca en la tira solo las escenas que ya pasaron", () => {
    expect([...escenasVerificadas(conLedger, 3)]).toEqual([2]);
    expect([...escenasVerificadas(conLedger, 5)]).toEqual([2, 4]);
  });
});
