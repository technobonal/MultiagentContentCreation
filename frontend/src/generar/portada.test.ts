import { describe, expect, it } from "vitest";
import ejemplo from "../../../contracts/recordings/ejemplo_huerta.json";
import type { Evento } from "../timeline/types.ts";
import { estadoDePortada, pedirPortada, seDibuja, type Portada } from "./portada.ts";

const DE_LA_PORTADA = ["run_iniciada", "plantilla_elegida", "escribir_texto", "colocar_fondo"];
const eventos = (ejemplo.eventos as unknown as Evento[])
  .filter((e) => DE_LA_PORTADA.includes(e.tipo) && (e.tipo !== "colocar_fondo" || e.slide === 1));
const portada: Portada = { pieza: "carrusel", titulo: "Hola", eventos, ajustes: {} };

describe("portada", () => {
  it("dibuja el slide 1 aunque los eventos lleguen salteados", () => {
    const e = estadoDePortada(portada);
    expect(e.hueco).toBeNull();
    expect(e.slideActivo).toBe(1);
    expect(e.runId).toBe(eventos[0]?.run_id); // de ahí sale la dirección de la foto
    expect(seDibuja(portada, e)).toBe(true);
  });

  it("aplica el texto corregido después de aprobar", () => {
    const e = estadoDePortada({ ...portada, ajustes: { textos: [{ slide: 1, campo: "titulo", texto: "Otro" }] } });
    expect(e.lienzo.textos[1]?.titulo).toBe("Otro");
  });

  it("no intenta dibujar un Reel ni una pieza que falló al empezar", () => {
    expect(seDibuja({ ...portada, pieza: "reel" }, estadoDePortada(portada))).toBe(false);
    const vacia = { ...portada, eventos: [] };
    expect(seDibuja(vacia, estadoDePortada(vacia))).toBe(false);
  });

  it("si el servidor falla devuelve null", async () => {
    expect(await pedirPortada("r", (async () => new Response("", { status: 404 })) as unknown as typeof fetch)).toBeNull();
  });
});
