// PO1-c5 · La pantalla nombra lo que la persona pidió: carrusel, póster o Reel (y su estado final con ese nombre).
import { describe, expect, it } from "vitest";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado, PayloadRunIniciada } from "../timeline/types.ts";
import { NombrePieza, detalleDeFase, estadoDePieza, faseDeEstado, nombrePieza, piezaVisible } from "./fase.ts";

const RUN: PayloadRunIniciada = {
  entrada_ref: "run_1", plataforma: "instagram", idioma_salida: "es", num_slides: 6, verificacion: "verificada",
  fuente: { tipo: "documento", atribucion: "Guía", licencia: "uso_interno" },
} as PayloadRunIniciada;

function con(run: Partial<PayloadRunIniciada>, extra: Partial<Estado> = {}): Estado {
  return { ...crearEstadoInicial(), run: { ...RUN, ...run }, ...extra } as Estado;
}

describe("piezaVisible", () => {
  it("distingue carrusel, póster y Reel solo (un Reel extra no cambia la pieza)", () => {
    expect(piezaVisible(con({}))).toBe("carrusel");
    expect(piezaVisible(con({ pieza: "poster" }))).toBe("poster");
    expect(piezaVisible(con({ reel: "principal" }))).toBe("reel");
    expect(piezaVisible(con({ reel: "extra" }))).toBe("carrusel");
    expect(piezaVisible(con({ pieza: "poster", reel: "extra" }))).toBe("poster");
  });

  it("dice el nombre y el estado final con la pieza", () => {
    expect(nombrePieza(con({ pieza: "poster" }))).toBe("póster");
    expect(NombrePieza(con({ pieza: "poster" }))).toBe("Póster");
    expect(estadoDePieza(con({ pieza: "poster" }), true)).toBe("Póster aprobado");
    expect(estadoDePieza(con({ reel: "principal" }), false)).toBe("Reel rechazado");
    expect(estadoDePieza(con({}), true, "pt-BR")).toBe("Carrossel aprovado");
  });

  it("la fase de un run cerrado dice qué quedó aprobado, y el Reel solo cuenta escenas", () => {
    const cerrado = con({ pieza: "poster" }, {
      ultimoSeq: 9,
      agentes: { sistema: { seq: 9, tipo: "run_finalizada" } },
      final: { estado_final: "aprobada_con_advertencias" },
    } as unknown as Partial<Estado>);
    expect(faseDeEstado(cerrado, "es")).toBe("Póster aprobado");
    const inicio = con({ reel: "principal" }, {
      ultimoSeq: 1, agentes: { sistema: { seq: 1, tipo: "run_iniciada" } },
    } as unknown as Partial<Estado>);
    expect(detalleDeFase(inicio, "es")).toBe("Reel · 6 escenas · es");
  });
});
