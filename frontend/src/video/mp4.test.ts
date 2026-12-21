import { describe, expect, it } from "vitest";
import { pedirNdjson } from "../lib/ndjson.ts";
import { enCurso, reducirRender, RENDER_INICIAL, textoBoton, type MensajeRender } from "./mp4.ts";

describe("reducirRender", () => {
  it("pasa por espera y progreso hasta listo, sin que el porcentaje retroceda", () => {
    let e = reducirRender(RENDER_INICIAL, { tipo: "espera" });
    expect(textoBoton(e)).toBe("En la fila del render…");
    e = reducirRender(e, { tipo: "progreso", pct: 40 });
    e = reducirRender(e, { tipo: "progreso", pct: 30 });
    expect(e).toEqual({ fase: "progreso", pct: 40 });
    expect(enCurso(e)).toBe(true);
    expect(textoBoton(e)).toBe("Renderizando 40 %");
    e = reducirRender(e, { tipo: "listo", url: "/api/runs/r/video/mp4/v.mp4" });
    expect(e).toEqual({ fase: "listo", url: "/api/runs/r/video/mp4/v.mp4", avisos: [] });
    const conAviso = reducirRender(e, { tipo: "listo", url: "v.mp4", avisos: ["Escena 2: hay textos encimados."] });
    expect(conAviso).toMatchObject({ avisos: ["Escena 2: hay textos encimados."] });
    expect(enCurso(e)).toBe(false);
    expect(textoBoton(e)).toBe("Descargar de nuevo");
    expect(reducirRender(e, { tipo: "reiniciar" })).toBe(RENDER_INICIAL);
  });

  it("un error sin motivos igual explica algo", () => {
    const e = reducirRender(RENDER_INICIAL, { tipo: "error", motivos: [] });
    expect(e).toEqual({ fase: "error", motivos: ["No se pudo renderizar el video."] });
  });
});

describe("pedirNdjson con el render", () => {
  it("el rechazo del servidor (guion infiel) llega como error con sus motivos", async () => {
    const vistos: unknown[] = [];
    const llamar = async () =>
      new Response(JSON.stringify({ motivos: ["escena 1: el texto no es uno de los textos aprobados del carrusel"] }), {
        status: 422,
      });
    await pedirNdjson<MensajeRender>("/api/runs/r/video/mp4", {
      cuerpo: {},
      finales: ["listo"],
      sinConexion: "x",
      corte: "y",
      alMensaje: (m) => vistos.push(m),
      llamar: llamar as typeof fetch,
    });
    expect(vistos).toEqual([{ tipo: "error", motivos: ["escena 1: el texto no es uno de los textos aprobados del carrusel"] }]);
  });
});
