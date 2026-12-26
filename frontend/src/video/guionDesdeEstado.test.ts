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

  it("da más tiempo a los textos largos, entre 1,5 y 4 segundos (ritmo de Reel, c5-8b)", () => {
    expect(segundosParaLeer("Corto")).toBe(1.5);
    expect(segundosParaLeer("Seis palabras se leen en dos")).toBe(2.5);
    expect(segundosParaLeer(new Array(60).fill("palabra").join(" "))).toBe(4);
    expect(segundosParaLeer("Corto", 1.4, 2.5)).toBe(2.5);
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

  it("run_69c410a8: un póster (un solo slide) suma sus otros campos al desarrollo, no solo portada y cierre", () => {
    const base = crearEstadoInicial();
    const poster = {
      ...base,
      lienzo: {
        ...base.lienzo,
        textos: {
          1: {
            titulo: "Tu derecho a la salud",
            bajada: "Información clara para cuidarte",
            cuando: "Sábado 20 de diciembre",
            donde: "Centro de salud del barrio",
            cta: "Reservá tu turno",
          },
        },
      },
    } as typeof base;
    const g = guionDesdeEstado(poster, "tipografia_cinetica")!;
    expect(g.escenas.map((e) => e.texto)).toEqual([
      "Tu derecho a la salud",
      "Información clara para cuidarte",
      "Sábado 20 de diciembre",
      "Centro de salud del barrio",
      "Reservá tu turno",
    ]);
    expect(g.escenas[2]).toMatchObject({ tipo: "dato", numero: 20 });
    // Póster: entre 7 y 12 s (la misma regla que el backend).
    const total = g.escenas.reduce((s, e) => s + e.segundos, 0);
    expect(total).toBeGreaterThanOrEqual(7);
    expect(total).toBeLessThanOrEqual(12);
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

  it("PO1-c5: un CTA más largo que el cierre del Reel (80) se cambia por el cierre fijo y el guion sigue válido", () => {
    const base = reducirTodos(crearEstadoInicial(), cargarGrabacion("b5_cifra_inventada").eventos);
    const slide = Number(Object.keys(base.lienzo.textos).find((n) => base.lienzo.textos[Number(n)]?.cta) ?? 6);
    const largo = "Guarda este carrusel y descubre cómo tu hogar en Dubai puede transformar tu bienestar hoy";
    const estado = {
      ...base,
      lienzo: { ...base.lienzo, textos: { ...base.lienzo.textos, [slide]: { ...base.lienzo.textos[slide], cta: largo } } },
    };
    const guion = guionDesdeEstado(estado, "poster_plano")!;
    expect(guion.escenas.at(-1)).toMatchObject({ tipo: "cierre", texto: "Guárdalo para después" });
  });
});
