// Cambiar las letras de un carrusel aprobado: el ajuste se aplica sobre lo que eligió el run y se guarda en el servidor.
import { describe, expect, it, vi } from "vitest";
import { conAjustes, guardarEfecto, pedirAjustes } from "./ajustesRun.ts";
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

describe("servidor", () => {
  it("guarda con PUT y devuelve los ajustes vigentes", async () => {
    const llamar = vi.fn(async () => respuesta(200, { efecto: "neon" }));
    expect(await guardarEfecto("run_1", "neon", llamar as never)).toEqual({ ok: true, ajustes: { efecto: "neon" } });
    expect(llamar).toHaveBeenCalledWith("/api/runs/run_1/ajustes", expect.objectContaining({ method: "PUT", body: '{"efecto":"neon"}' }));
  });

  it("si el servidor lo rechaza, devuelve su motivo", async () => {
    const llamar = async () => respuesta(409, { motivos: ["Las letras se cambian cuando el carrusel ya terminó."] });
    expect(await guardarEfecto("run_1", "neon", llamar as never)).toEqual({ ok: false, error: "Las letras se cambian cuando el carrusel ya terminó." });
  });

  it("al leer, un error o la falta de conexión se ven como «sin ajustes»", async () => {
    expect(await pedirAjustes("r", (async () => respuesta(404, {})) as never)).toEqual({});
    expect(await pedirAjustes("r", (async () => { throw new Error("red"); }) as never)).toEqual({});
  });
});
