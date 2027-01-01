import { describe, expect, it } from "vitest";
import { buscar, filtrosDe } from "./buscarPiezas.ts";

const fila = (run_id: string, estado: string, fuente: string) =>
  ({ run_id, estado, fuente, fecha: null, plantilla_id: "", respaldadas: null, totales: null });
const lista = [fila("a", "aprobada", "guía-médica.pdf"), fila("b", "rechazada", "scrum.txt"), fila("c", "aprobada_sin_visto_bueno", "scrum.txt")];
const titulo = (id: string) => ({ a: "Tus derechos", b: "Qué es un sprint", c: "" })[id] ?? "";
const ids = (texto: string, filtro: Parameters<typeof buscar>[2] = "todas") => buscar(lista, texto, filtro, titulo).map((c) => c.run_id);

describe("buscar en «Mis piezas»", () => {
  it("encuentra por título o documento, sin tildes ni mayúsculas", () => {
    expect(ids("")).toEqual(["a", "b", "c"]);
    expect(ids("GUIA derechos")).toEqual(["a"]);
    expect(ids("scrum")).toEqual(["b", "c"]);
    expect(ids("scrum", "aprobadas")).toEqual(["c"]);
    expect(ids("docker")).toEqual([]);
  });

  it("solo ofrece los filtros que muestran algo", () => {
    expect(filtrosDe(lista)).toEqual([{ id: "todas", cuantas: 3 }, { id: "aprobadas", cuantas: 2 }, { id: "sin_aprobar", cuantas: 1 }]);
  });
});
