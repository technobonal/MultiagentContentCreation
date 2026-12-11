import { describe, expect, it } from "vitest";
import { cargarGrabacion } from "../lib/grabacion.ts";
import { crearEstadoInicial, reducirTodos } from "../timeline/reducer.ts";
import { conFotosDelLienzo, destacarDeTitulo, escenaDeTexto, guionDesdeEstado, segundosParaLeer } from "./guionDesdeEstado.ts";

describe("escenaDeTexto", () => {
  it("un texto con número es un dato: cuenta el número y destaca la cifra con su unidad", () => {
    const e = escenaDeTexto("El Daily Scrum dura como máximo 15 minutos y se hace todos los días.");
    expect(e).toMatchObject({ tipo: "dato", numero: 15, unidad: "min", destacar: "15 minutos" });
  });

  it("acepta decimales con coma y porcentajes", () => {
    expect(escenaDeTexto("Creció un 2,5 % este año")).toMatchObject({ numero: 2.5, unidad: "%" });
  });

  it("una letra suelta después del número no se toma como unidad", () => {
    expect(escenaDeTexto("Son 15 hace rato")).toMatchObject({ tipo: "dato", numero: 15, unidad: "", destacar: "15" });
  });

  it("sin número es una frase", () => {
    expect(escenaDeTexto("La transparencia es la base")).toMatchObject({ tipo: "frase" });
  });
});

describe("destacarDeTitulo y segundosParaLeer", () => {
  it("destaca lo que sigue a los dos puntos, o las dos últimas palabras", () => {
    expect(destacarDeTitulo("Eventos de Scrum: cuánto dura cada uno")).toBe("cuánto dura cada uno");
    expect(destacarDeTitulo("Cómo dormir mejor")).toBe("dormir mejor");
  });

  it("da más tiempo a los textos largos, entre 3 y 5,5 segundos", () => {
    expect(segundosParaLeer("Corto")).toBe(3);
    expect(segundosParaLeer(new Array(60).fill("palabra").join(" "))).toBe(5.5);
  });
});

describe("guionDesdeEstado", () => {
  it("sin textos en el lienzo no hay guion", () => {
    expect(guionDesdeEstado(crearEstadoInicial(), "poster_plano")).toBeNull();
  });

  it("con la grabación b5 arma portada, datos y cierre solo con textos del lienzo", () => {
    const g = cargarGrabacion("b5_cifra_inventada");
    const estado = reducirTodos(crearEstadoInicial(), g.eventos);
    const guion = guionDesdeEstado(estado, "tipografia_cinetica");
    expect(guion).not.toBeNull();
    expect(guion!.estilo).toBe("tipografia_cinetica");
    expect(guion!.escenas[0]).toMatchObject({ tipo: "portada", texto: "Eventos de Scrum: cuánto dura cada uno" });
    // El dato corregido por el revisor (15, no 30) es el que llega al video.
    expect(guion!.escenas).toContainEqual(expect.objectContaining({ tipo: "dato", numero: 15 }));
    expect(guion!.escenas.at(-1)).toMatchObject({ tipo: "cierre" });
    // Todo texto del video sale tal cual del lienzo.
    const delLienzo = Object.values(estado.lienzo.textos).flatMap((campos) => Object.values(campos));
    for (const e of guion!.escenas.slice(0, -1)) expect(delLienzo).toContain(e.texto);
  });

  it("F1: cada escena lleva la foto de su slide, sin repetir, y la portada toma una libre si la suya falta", () => {
    const base = reducirTodos(crearEstadoInicial(), cargarGrabacion("b5_cifra_inventada").eventos);
    const foto = (referencia: string) => ({
      foto: { referencia, licencia: base.run!.fuente.licencia, texto_alternativo: `Foto ${referencia}` },
    });
    const conFotos = (imagenes: Record<number, ReturnType<typeof foto>>) => ({
      ...base,
      runId: "run_x",
      lienzo: { ...base.lienzo, imagenes },
    });
    const g = guionDesdeEstado(conFotos({ 1: foto("foto-1"), 3: foto("foto-3") }), "poster_plano")!;
    expect(g.escenas[0]).toMatchObject({ imagen: { src: "/api/runs/run_x/imagenes/foto-1", alt: "Foto foto-1" } });
    expect(g.escenas[1]).toMatchObject({ imagen: { src: "/api/runs/run_x/imagenes/foto-3" } });
    expect(g.escenas[2]).not.toHaveProperty("imagen"); // el slide 4 no tiene foto
    expect(g.escenas.at(-1)).not.toHaveProperty("imagen");

    // Sin foto en el slide 1: la portada toma una libre (la del slide 6, que no tiene escena); la del 4 es del 4.
    const sinPortada = guionDesdeEstado(conFotos({ 4: foto("foto-4"), 6: foto("foto-6") }), "poster_plano")!;
    expect(sinPortada.escenas[0]).toMatchObject({ imagen: { src: "/api/runs/run_x/imagenes/foto-6" } });
    expect(sinPortada.escenas[2]).toMatchObject({ imagen: { src: "/api/runs/run_x/imagenes/foto-4" } });
    const srcs = sinPortada.escenas.flatMap((e) => ("imagen" in e && e.imagen ? [e.imagen.src] : []));
    expect(new Set(srcs).size).toBe(srcs.length);
  });

  it("F1: al guion del Director (sin fotos) se le pone la foto del slide de donde sale cada texto", () => {
    const base = reducirTodos(crearEstadoInicial(), cargarGrabacion("b5_cifra_inventada").eventos);
    const ficha = { referencia: "foto-4", licencia: base.run!.fuente.licencia, texto_alternativo: "Foto 4" };
    const estado = { ...base, runId: "run_x", lienzo: { ...base.lienzo, imagenes: { 4: { foto: ficha } } } };
    const sinFotos = guionDesdeEstado({ ...base, runId: "run_x" }, "poster_plano")!;
    const g = conFotosDelLienzo(sinFotos, estado);
    const delSlide4 = g.escenas.find((e) => e.texto === base.lienzo.textos[4]!.cuerpo!.replace(/\s+/g, " ").trim());
    expect(delSlide4).toMatchObject({ imagen: { src: "/api/runs/run_x/imagenes/foto-4", alt: "Foto 4" } });
    expect(g.escenas.filter((e) => "imagen" in e && e.imagen)).toHaveLength(1);
  });
});
