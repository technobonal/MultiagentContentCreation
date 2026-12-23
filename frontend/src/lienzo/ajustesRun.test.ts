// Cambiar las letras de un carrusel aprobado: el ajuste se aplica sobre lo que eligió el run y se guarda en el servidor.
import { describe, expect, it, vi } from "vitest";
import { conAjustes, esMotivoDeDiseno, estadoConAjustes, guardarAjuste, pedirAjustes } from "./ajustesRun.ts";
import type { EleccionPlantilla } from "./usePlantilla.ts";

const respuesta = (status: number, cuerpo: unknown) =>
  ({ ok: status < 400, status, json: async () => cuerpo }) as Response;

describe("conAjustes", () => {
  const eleccion: EleccionPlantilla = { efecto: "lava", composicion: "x" as never };

  it("sin ajustes queda la elección del run, tal cual", () => {
    expect(conAjustes(eleccion, null)).toBe(eleccion);
    expect(conAjustes(eleccion, {})).toBe(eleccion);
  });

  it("el efecto elegido después reemplaza al del run; «ninguno» lo saca; el resto no cambia", () => {
    expect(conAjustes(eleccion, { efecto: "neon" })).toEqual({ efecto: "neon", composicion: "x" });
    expect(conAjustes(eleccion, { efecto: "ninguno" }).efecto).toBeUndefined();
  });
});

describe("paleta", () => {
  it("la elección usa los colores de la paleta nueva", () => {
    const v = { id: "zafiro", reemplazos: { "#111111": "#0000FF" } };
    expect(conAjustes({}, { variante: v }).reemplazos).toEqual(v.reemplazos);
  });

  it("los fondos de los eventos pasan de la paleta del run a la nueva; los ajenos quedan igual", () => {
    const estado = {
      plantilla: { plantilla_id: "x", variante: { id: "atardecer", reemplazos: { "#ff4fd8": "#ff8a3d" } } },
      lienzo: { fondos: { 1: { tipo: "color", valor: "#FF8A3D" }, 2: { tipo: "color", valor: "#123456" } } },
    } as never;
    const nuevo = estadoConAjustes(estado, { variante: { id: "boreal", reemplazos: { "#FF4FD8": "#22C55E" } } });
    expect(nuevo.lienzo.fondos[1]).toEqual({ tipo: "color", valor: "#22C55E" });
    expect(nuevo.lienzo.fondos[2]).toEqual({ tipo: "color", valor: "#123456" });
    // Volver a la original (sin reemplazos) devuelve el color de la plantilla.
    expect(estadoConAjustes(estado, { variante: { id: "aurora", reemplazos: {} } }).lienzo.fondos[1]).toEqual({ tipo: "color", valor: "#FF4FD8" });
    expect(estadoConAjustes(estado, { efecto: "neon" })).toBe(estado);
  });
});

describe("servidor", () => {
  it("la paleta viaja solo con su id", async () => {
    const llamar = vi.fn(async () => respuesta(200, {}));
    await guardarAjuste("r", { variante: { id: "boreal", reemplazos: { a: "b" } } }, llamar as never);
    expect(llamar).toHaveBeenCalledWith("/api/runs/r/ajustes", expect.objectContaining({ body: '{"variante":"boreal"}' }));
  });

  it("guarda con PUT y devuelve los ajustes vigentes", async () => {
    const llamar = vi.fn(async () => respuesta(200, { efecto: "neon" }));
    expect(await guardarAjuste("run_1", { efecto: "neon" }, llamar as never)).toEqual({ ok: true, ajustes: { efecto: "neon" } });
    expect(llamar).toHaveBeenCalledWith("/api/runs/run_1/ajustes", expect.objectContaining({ method: "PUT", body: '{"efecto":"neon"}' }));
  });

  it("si el servidor lo rechaza, devuelve su motivo", async () => {
    const llamar = async () => respuesta(409, { motivos: ["Las letras se cambian cuando el carrusel ya terminó."] });
    expect(await guardarAjuste("run_1", { efecto: "neon" }, llamar as never)).toEqual({ ok: false, error: "Las letras se cambian cuando el carrusel ya terminó." });
  });

  it("al leer, un error o la falta de conexión se ven como «sin ajustes»", async () => {
    expect(await pedirAjustes("r", (async () => respuesta(404, {})) as never)).toEqual({});
    expect(await pedirAjustes("r", (async () => { throw new Error("red"); }) as never)).toEqual({});
  });
});

describe("esMotivoDeDiseno", () => {
  it("reconoce cuando el rechazo es por el color o las letras (es y pt-BR)", () => {
    for (const m of ["no me gusto el color de la letras", "Las letras naranjas", "não gostei da cor", "otra paleta", "el efecto"]) {
      expect(esMotivoDeDiseno(m)).toBe(true);
    }
  });

  it("no confunde un problema de contenido (ni la «fuente», que es el documento)", () => {
    for (const m of ["el dato está mal", "no cita la fuente", "falta el slide 3", "colocaron mal el título"]) {
      expect(esMotivoDeDiseno(m)).toBe(false);
    }
  });
});
