// F5b: el slide que quedó sin foto recibe su disposición «sin_foto» con el colocar_fondo.
import { describe, expect, it } from "vitest";
import { validarEvento } from "../lib/validar.ts";
import { crearEstadoInicial, reducirTodos } from "./reducer.ts";
import type { Evento } from "./types.ts";

const SIN_FOTO = { id: "sin_foto", elementos: [{ campo: "titulo", y: 425, alto: 124 }, { campo: "cuerpo", y: 593, alto: 312 }] };

function fondo(seq: number, disposicion?: typeof SIN_FOTO): Evento {
  return {
    version: "0.1", run_id: "run_demo", seq, timestamp: "2026-12-07T10:00:00Z", origen: "real",
    agente: "director_arte", tipo: "colocar_fondo", slide: 3,
    payload: { fondo: { tipo: "color", valor: "#0F172A" }, ...(disposicion ? { disposicion } : {}) },
  } as Evento;
}

describe("colocar_fondo con disposición sin_foto", () => {
  it("el contrato la acepta", () => {
    expect(validarEvento(fondo(1, SIN_FOTO))).toEqual({ ok: true });
    expect(validarEvento(fondo(1, { id: "sin_foto", elementos: [] } as unknown as typeof SIN_FOTO)).ok).toBe(false);
  });

  it("el reductor la guarda por slide y la quita si un fondo posterior no la trae", () => {
    const con = reducirTodos(crearEstadoInicial(), [fondo(1, SIN_FOTO)]);
    expect(con.lienzo.disposiciones?.[3]).toEqual(SIN_FOTO);
    const sin = reducirTodos(con, [fondo(2)]);
    expect(sin.lienzo.disposiciones?.[3]).toBeUndefined();
  });
});
