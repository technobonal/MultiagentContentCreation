// @vitest-environment happy-dom
// Reel solo terminado: la columna Equipo cuenta «Cómo se hizo tu Reel» en una línea de tiempo (no tres fichas).
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { MesaAgentes } from "./MesaAgentes.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
let contenedor: HTMLDivElement | null = null;

afterEach(() => {
  act(() => raiz?.unmount());
  contenedor?.remove();
});

function montar(estado: Estado) {
  contenedor = document.createElement("div");
  document.body.append(contenedor);
  raiz = createRoot(contenedor);
  act(() => raiz!.render(<MesaAgentes estado={estado} idioma="es" />));
}

const reelTerminado = (excepcion?: { motivo: string }) =>
  ({
    run: { reel: "principal" },
    final: { estado_final: "aprobada" },
    decision: excepcion ? { excepcion } : {},
    agentes: {},
    eventos: [],
    lienzo: { textos: { 1: { titulo: "a" }, 2: { cuerpo: "b" }, 3: { cuerpo: "c" }, 4: { cta: "d" } } },
    notasDirector: { retencion: "Gancho en el primer segundo.", ritmo: "Cortes al compás." },
  }) as unknown as Estado;

describe("MesaAgentes · Reel solo terminado", () => {
  it("muestra los tres pasos con lo que hizo cada uno y las notas del Director a la vista", () => {
    montar(reelTerminado());
    const pasos = [...contenedor!.querySelectorAll(".linea-paso")].map((li) => li.textContent);
    expect(contenedor!.querySelector(".como-se-hizo-titulo")?.textContent).toBe("Cómo se hizo tu Reel");
    expect(pasos).toHaveLength(3);
    expect(pasos[0]).toContain("Director del Reel");
    expect(pasos[0]).toContain("Escribió 4 escenas desde la fuente");
    expect(pasos[0]).toContain("Retención");
    expect(pasos[0]).toContain("Cortes al compás.");
    expect(pasos[1]).toContain("Comparó cada escena con su cita en la fuente");
    expect(pasos[2]).toContain("Aprobaste el Reel");
    expect(contenedor!.querySelector(".agente")).toBeNull(); // ya no son fichas sueltas
  });

  it("si se aprobó sin visto bueno, lo dice", () => {
    montar(reelTerminado({ motivo: "seguí así" }));
    expect(contenedor!.textContent).toContain("Aprobaste el Reel sin visto bueno");
  });
});
