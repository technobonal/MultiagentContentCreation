import { describe, expect, it } from "vitest";
import { armarEntrada, faltantes, iniciarRun, nombrePlantilla, pedirFuentes, subirFuente } from "./api.ts";
import type { Pedido } from "./api.ts";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { ESQUEMAS } from "../lib/esquemas.ts";

const ID_ENTRADA = "https://multiagent.local/contracts/input/input.schema.json";

// El mismo contrato de entrada que valida el backend (contracts/input/input.schema.json).
const ajv = new Ajv2020({ allErrors: true, strictTypes: false, strictRequired: false });
addFormats(ajv);
for (const e of ESQUEMAS) ajv.addSchema(e);
const validarEntrada = ajv.getSchema(ID_ENTRADA)!;
const comprobarEntrada = (dato: unknown) => (validarEntrada(dato) ? [] : (validarEntrada.errors ?? []));

const PEDIDO: Pedido = {
  fuente: "guia.md",
  plantilla: "auto",
  idioma: "es",
  atribucion: "  Equipo Scrum  ",
  licencia: "Uso interno",
};

const json = (status: number, cuerpo: unknown) =>
  (async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;

describe("armarEntrada", () => {
  it("con plantilla automática no manda diseño y limpia los espacios", () => {
    const e = armarEntrada(PEDIDO);
    expect(e).toEqual({
      fuente: { tipo: "documento", referencia: "guia.md", idioma_salida: "es", atribucion: "Equipo Scrum", licencia: "Uso interno" },
      destino: { red: "instagram", formato: "carrusel_1080x1350" },
    });
    expect(comprobarEntrada(e)).toEqual([]);
  });

  it("con plantilla elegida la manda fija y sigue cumpliendo el contrato", () => {
    const e = armarEntrada({ ...PEDIDO, plantilla: "ig_carrusel_pasos_oscuro_6slides", idioma: "pt-BR" });
    expect(e.diseno).toEqual({ plantilla: { modo: "fijo", valor: "ig_carrusel_pasos_oscuro_6slides" } });
    expect(comprobarEntrada(e)).toEqual([]);
  });
});

describe("faltantes", () => {
  it("pide fuente, autor y licencia", () => {
    expect(faltantes({ ...PEDIDO, fuente: "", atribucion: " ", licencia: "" })).toHaveLength(3);
    expect(faltantes(PEDIDO)).toEqual([]);
  });
});

describe("llamadas al backend", () => {
  it("devuelve los motivos del servidor en vez de tirar", async () => {
    const r = await iniciarRun(PEDIDO, json(422, { motivos: ["La fuente no existe."] }));
    expect(r).toEqual({ ok: false, error: "La fuente no existe." });
  });

  it("sin conexión avisa que el backend no responde", async () => {
    const caido = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const r = await pedirFuentes(caido);
    expect(r.ok).toBe(false);
  });

  it("subir devuelve el nombre final y iniciar el run_id", async () => {
    const archivo = new File(["# hola"], "nota.md");
    expect(await subirFuente(archivo, json(201, { nombre: "nota (2).md" }))).toEqual({ ok: true, datos: "nota (2).md" });
    expect(await iniciarRun(PEDIDO, json(201, { run_id: "run_abc" }))).toEqual({ ok: true, datos: "run_abc" });
  });
});

describe("nombrePlantilla", () => {
  it("toma el estilo del id", () => {
    expect(nombrePlantilla("ig_carrusel_pasos_capsula_6slides")).toBe("Cápsula");
    expect(nombrePlantilla("ig_carrusel_pasos_neon_6slides")).toBe("Neon");
  });
});
