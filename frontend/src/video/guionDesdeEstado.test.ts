import { describe, expect, it } from "vitest";
import { cargarGrabacion } from "../lib/grabacion.ts";
import { crearEstadoInicial, reducirTodos } from "../timeline/reducer.ts";
import { destacarDeTitulo, escenaDeTexto, guionDesdeEstado, segundosParaLeer } from "./guionDesdeEstado.ts";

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
});
