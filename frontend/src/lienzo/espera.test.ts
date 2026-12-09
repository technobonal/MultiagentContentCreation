import { describe, expect, it } from "vitest";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { agenteEnSilencio, puedeEstarEsperando, SILENCIO_MIN_SEG, textoEspera, textoFila } from "./espera.ts";

function estado(cambios: Partial<Estado> = {}): Estado {
  return { ...crearEstadoInicial(), ...cambios };
}

describe("textoEspera", () => {
  it("no avisa con un silencio corto", () => {
    expect(textoEspera(0)).toBeNull();
    expect(textoEspera(SILENCIO_MIN_SEG - 0.1)).toBeNull();
  });
  it("avisa desde el mínimo y muestra los segundos enteros", () => {
    expect(textoEspera(SILENCIO_MIN_SEG)).toContain(`${SILENCIO_MIN_SEG} s`);
    expect(textoEspera(12.9)).toContain("12 s");
  });
});

describe("puedeEstarEsperando", () => {
  it("es falso antes del primer evento", () => {
    expect(puedeEstarEsperando(estado())).toBe(false);
  });
  it("es verdadero con el run abierto y sin cierre", () => {
    expect(puedeEstarEsperando(estado({ ultimoSeq: 5 }))).toBe(true);
  });
  it("es falso si el run terminó o espera a una persona", () => {
    expect(puedeEstarEsperando(estado({ ultimoSeq: 5, final: {} as Estado["final"] }))).toBe(false);
    const revision = {} as unknown as NonNullable<Estado["revision"]>;
    expect(puedeEstarEsperando(estado({ ultimoSeq: 5, revision }))).toBe(false);
  });
});

describe("agenteEnSilencio", () => {
  const conUltimo = (agente: string, tipo: string) =>
    estado({ ultimoSeq: 9, agentes: { [agente]: { seq: 9, tipo } } as unknown as Estado["agentes"] });
  it("tras el director de arte, el que trabaja en silencio es el revisor", () => {
    expect(agenteEnSilencio(conUltimo("director_arte", "escribir_texto"))).toBe("revisor");
  });
  it("con otro agente no adivina", () => {
    expect(agenteEnSilencio(conUltimo("redactor", "texto_propuesto"))).toBeNull();
  });
  it("con el run cerrado no hay nadie trabajando", () => {
    const cerrado = { ...conUltimo("director_arte", "escribir_texto"), final: {} as Estado["final"] };
    expect(agenteEnSilencio(cerrado)).toBeNull();
  });
  it("el aviso nombra al revisor", () => {
    expect(textoEspera(40.2, "revisor")).toBe("Revisor verificando… 40 s (esperando cupo del modelo).");
  });
});

describe("textoFila", () => {
  it("solo habla cuando el run espera turno", () => {
    expect(textoFila(null)).toBeNull();
    expect(textoFila(0)).toBeNull();
    expect(textoFila(1)).toMatch(/^Estás 1\.º en la fila\. Sos el próximo:/);
    expect(textoFila(2)).toMatch(/Hay 1 carrusel esperando antes/);
    expect(textoFila(4)).toMatch(/Hay 3 carruseles esperando antes/);
  });
});
