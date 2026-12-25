// @vitest-environment happy-dom
/** UX2 · El autor no se inventa y el aviso de lo que falta lleva hasta su paso. */
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { faltas, type Pedido } from "./api.ts";
import { autorDe, autoresUsados, esNombreDeArchivo, recordarAutor } from "./autores.ts";
import { irAlPaso } from "./irAlPaso.ts";

beforeEach(() => localStorage.clear());
afterEach(() => {
  document.body.innerHTML = "";
});

it("un documento nuevo no trae autor; el que ya se escribió se recuerda para ese documento", () => {
  expect(autorDe("salud.pdf")).toBe("");
  recordarAutor("salud.pdf", " Ana Pérez ");
  recordarAutor("guia.txt", "Instituto Sur");
  recordarAutor("otra.txt", "Ana Pérez");
  expect(autorDe("salud.pdf")).toBe("Ana Pérez");
  expect(autoresUsados()).toEqual(["Ana Pérez", "Instituto Sur"]);
  recordarAutor("salud.pdf", " "); // un campo vacío no borra lo recordado
  expect(autorDe("salud.pdf")).toBe("Ana Pérez");
});

it("lo guardado roto o con nombres raros no rompe el formulario", () => {
  localStorage.setItem("autores-fuente", "no es json");
  expect(autorDe("a.txt")).toBe("");
  expect(autoresUsados()).toEqual([]);
  localStorage.setItem("autores-fuente", "{}");
  expect(autorDe("constructor")).toBe("");
});

it("reconoce el autor que antes salía del nombre del archivo", () => {
  expect(esNombreDeArchivo("guia scrum", "guia_scrum.pdf")).toBe(true);
  expect(esNombreDeArchivo("Ana", "guia_scrum.pdf")).toBe(false);
  expect(esNombreDeArchivo("", "")).toBe(false);
});

it("cada falta dice en qué paso se completa, en el orden de la pantalla", () => {
  const p: Pedido = {
    fuente: "", atribucion: "", licencia: "", plantilla: "oscuro", publico: "", objetivo: "", idioma: "es", nivel: "",
    fotos: "no", licenciaFotos: "",
  } as unknown as Pedido;
  expect(faltas(p).map((f) => f.paso)).toEqual([".paso-fuente", ".de-esta-fuente", ".de-esta-fuente"]);
});

it("lleva al paso, lo resalta y deja el cursor en su primer campo; si el paso no está, no hace nada", () => {
  document.body.innerHTML = '<div class="paso-fuente"><input type="file"><input id="autor"></div>';
  const paso = document.querySelector<HTMLElement>(".paso-fuente")!;
  paso.scrollIntoView = vi.fn();
  irAlPaso(".paso-fuente");
  expect(paso.scrollIntoView).toHaveBeenCalledOnce();
  expect(paso.classList.contains("paso-falta")).toBe(true);
  expect(document.activeElement?.id).toBe("autor");
  expect(() => irAlPaso(".no-existe")).not.toThrow();
});
