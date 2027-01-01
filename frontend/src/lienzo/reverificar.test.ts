import { describe, expect, it, vi } from "vitest";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { camposDelSlide, claveCampo } from "./aprobacion.ts";
import { motivoClaro } from "./mensajeDecision.ts";
import type { Informe } from "./aprobacion.ts";
import {
  cambiosDelSlide, cuerpoEdicion, esTopeReverificacion, pedirReverificacion, resultadoRevision, textosDelSlide,
  titularResultado,
} from "./reverificar.ts";

/** Estado con dos slides dibujados (slide 1: titulo y subtitulo; slide 2: cuerpo). */
function estado(): Estado {
  const base = crearEstadoInicial();
  return {
    ...base,
    lienzo: { ...base.lienzo, textos: { 1: { titulo: "Título 1", subtitulo: "Sub 1" }, 2: { cuerpo: "Cuerpo 2" } } },
  };
}

describe("cuerpoEdicion y cambiosDelSlide", () => {
  it("solo toma los campos cambiados de ESE slide, con el texto limpio", () => {
    const borradores = {
      [claveCampo(1, "titulo")]: "  Nuevo título  ",
      [claveCampo(1, "subtitulo")]: "Sub 1", // igual: no cuenta
      [claveCampo(2, "cuerpo")]: "Otro cuerpo", // otro slide: no entra
    };
    expect(cambiosDelSlide(estado(), borradores, 1)).toBe(1);
    expect(cuerpoEdicion(estado(), borradores, 1)).toEqual({
      slide: 1,
      modo: "edicion",
      ediciones: [{ slide: 1, campo: "titulo", texto: "Nuevo título" }],
    });
  });

  it("sin cambios, la lista de ediciones queda vacía", () => {
    expect(cambiosDelSlide(estado(), {}, 1)).toBe(0);
    expect(cuerpoEdicion(estado(), {}, 1)).toEqual({ slide: 1, modo: "edicion", ediciones: [] });
  });
});

describe("pedirReverificacion", () => {
  it("hace POST con el cuerpo y, en 202, devuelve ok", async () => {
    const llamar = vi.fn().mockResolvedValue(new Response(JSON.stringify({ run_id: "r", slide: 1, modo: "agente" }), { status: 202 }));
    await expect(pedirReverificacion("run 1", { slide: 1, modo: "agente" }, llamar)).resolves.toEqual({ ok: true });
    const [url, init] = llamar.mock.calls[0]!;
    expect(url).toBe("/api/runs/run%201/reverificar");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({ slide: 1, modo: "agente" });
  });

  it("devuelve los motivos del servidor (409/422) y nunca lanza", async () => {
    expect(await pedirReverificacion("r", { slide: 1, modo: "agente" }, vi.fn(async () => new Response(JSON.stringify({ motivos: ["Ya usaste las 3 correcciones de esta pieza."] }), { status: 409 }))))
      .toEqual({ ok: false, motivos: ["Ya usaste las 3 correcciones de esta pieza."] });
    expect(await pedirReverificacion("r", { slide: 1, modo: "agente" }, vi.fn(async () => Promise.reject(new Error("red"))) as unknown as typeof fetch))
      .toEqual({ ok: false, motivos: ["No se pudo conectar con el servidor."] });
  });

  it("reconoce el tope de re-verificaciones por su motivo", () => {
    expect(esTopeReverificacion(["Ya usaste las 3 correcciones de esta pieza."])).toBe(true);
    expect(esTopeReverificacion(["El slide no tiene cambios para verificar."])).toBe(false);
    expect(esTopeReverificacion([])).toBe(false);
  });
});

describe("resultadoRevision y titularResultado", () => {
  const informe = (color: "verde" | "rojo", motivos: string[] = []): Informe => ({
    visto_bueno: color === "verde",
    generales: [],
    slides: [{ slide: 1, color, motivos, avisos: [] }],
  });
  const antes = textosDelSlide(estado(), 1);

  it("el agente reescribió y quedó en verde: dice cuántos campos y muestra antes y después", () => {
    const despues = estado();
    const ahora: Estado = { ...despues, lienzo: { ...despues.lienzo, textos: { ...despues.lienzo.textos, 1: { titulo: "Nuevo", subtitulo: "Sub 1" } } } };
    const r = resultadoRevision({ slide: 1, modo: "agente", antes }, ahora, informe("verde"));
    expect(r.cambios).toEqual([{ campo: "titulo", antes: "Título 1", despues: "Nuevo" }]);
    expect(titularResultado(r)).toBe("Listo: el agente reescribió 1 campo y el slide quedó en verde.");
  });

  it("el agente no cambió nada y sigue en rojo: lo dice y trae los motivos del semáforo", () => {
    const r = resultadoRevision({ slide: 1, modo: "agente", antes }, estado(), informe("rojo", ["Cita no verificada"]));
    expect(r.cambios).toEqual([]);
    expect(r.motivos).toEqual(["Cita no verificada"]);
    expect(titularResultado(r)).toBe("El agente no encontró nada que pudiera corregir: el slide sigue en rojo.");
  });

  it("la edición de la persona: verde o rojo con su propio titular", () => {
    expect(titularResultado(resultadoRevision({ slide: 1, modo: "edicion", antes }, estado(), informe("verde")))).toMatch(/Tu edición quedó verificada/);
    expect(titularResultado(resultadoRevision({ slide: 1, modo: "edicion", antes }, estado(), informe("rojo")))).toMatch(/sigue en rojo/);
  });
});

describe("corregir todos los rojos", async () => {
  const { cuerpoTodosLosRojos, resumenTodosLosRojos, slidesEnRojo } = await import("./reverificar.ts");
  const fila = (slide: number, color: "verde" | "rojo") => ({ slide, color, motivos: [], avisos: [] });
  const informe = (...colores: ("verde" | "rojo")[]): Informe => ({
    visto_bueno: false, generales: [], slides: colores.map((c, i) => fila(i + 1, c)),
  });

  it("pide en un solo cuerpo todos los slides en rojo, en orden", () => {
    const i = informe("rojo", "verde", "rojo", "rojo");
    expect(slidesEnRojo(i)).toEqual([1, 3, 4]);
    expect(cuerpoTodosLosRojos(i)).toEqual({ slides: [1, 3, 4], modo: "agente" });
  });

  it("con menos de dos rojos no se ofrece (ya está el botón de cada slide)", () => {
    expect(cuerpoTodosLosRojos(informe("rojo", "verde"))).toBeNull();
    expect(cuerpoTodosLosRojos(informe("verde", "verde"))).toBeNull();
  });

  it("el resumen cuenta cuántos de los pedidos quedaron en verde", () => {
    expect(resumenTodosLosRojos([1, 3], informe("verde", "verde", "verde"))).toBe("Listo: 2 de 2 slides en verde.");
    expect(resumenTodosLosRojos([1, 3], informe("verde", "verde", "rojo"))).toMatch(/^Listo: 1 de 2 slides en verde\. Lo que sigue/);
    expect(resumenTodosLosRojos([1, 3], informe("rojo", "verde", "rojo"), "escenas")).toMatch(/^Siguen en rojo: 0 de 2 escenas/);
  });
});

describe("UF2: un póster al que le falta un dato", () => {
  const sinFecha = { ...estado(), hallazgos: { h1: { hallazgo_id: "h1", estado: "abierto", slide: 1, evidencia: "Campo «cuando» sin texto" } } } as unknown as Estado;

  it("el campo que falta se puede escribir, va primero y se envía", () => {
    expect(camposDelSlide(sinFecha, 1).map((c) => c.campo)).toEqual(["cuando", "titulo", "subtitulo"]);
    expect(camposDelSlide(sinFecha, 2).map((c) => c.campo)).toEqual(["cuerpo"]);
    const borradores = { [claveCampo(1, "cuando")]: "Jueves 12, 18:00" };
    expect(cambiosDelSlide(sinFecha, borradores, 1)).toBe(1);
    expect(cuerpoEdicion(sinFecha, borradores, 1)).toMatchObject({ ediciones: [{ slide: 1, campo: "cuando", texto: "Jueves 12, 18:00" }] });
  });

  it("el motivo se lee en palabras de todos los días", () => {
    expect(motivoClaro("Hallazgo h1 (bloqueante): Campo «cuando» sin texto")).toBe("Tu documento no dice la fecha.");
    expect(motivoClaro("Campo «oferta» sin texto")).toBe("Falta un texto: oferta.");
  });
});
