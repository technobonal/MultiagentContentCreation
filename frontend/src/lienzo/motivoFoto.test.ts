import { describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { burbujaCritica, motivoFoto } from "./posicionAvatar.ts";

// F4: la burbuja del director de arte cuenta por qué eligió la foto, leyendo el texto alternativo que arma el backend.
function conImagen(slide: number, texto_alternativo: string): Estado {
  const imagen = { referencia: "foto-1", licencia: "Uso autorizado", texto_alternativo };
  return { lienzo: { fondos: {}, textos: {}, imagenes: { [slide]: { imagen_portada: imagen } } } } as unknown as Estado;
}

describe("motivoFoto", () => {
  it("la foto de la página que cita el slide va por su tema", () => {
    const estado = conImagen(2, "Imagen de la página 7 de la fuente, junto al texto que cita este slide");
    expect(motivoFoto(estado, 2)).toEqual({ pagina: 7, tema: true });
  });

  it("sin el sufijo solo se sabe la página", () => {
    expect(motivoFoto(conImagen(3, "Imagen de la página 1 de la fuente"), 3)).toEqual({ pagina: 1, tema: false });
  });

  it("sin página o sin foto en el slide no hay motivo", () => {
    expect(motivoFoto(conImagen(1, "Foto del equipo"), 1)).toBeNull();
    expect(motivoFoto(conImagen(1, "Imagen de la página 2"), 4)).toBeNull();
  });
});

// F4 tanda 2: el crítico visual cuenta qué foto eligió y por qué (el motivo largo se recorta).
describe("burbujaCritica", () => {
  const es = (texto: string) => texto;
  const conCritica = (motivo: string) =>
    ({ criticas: { 2: { pagina: 5, descripcion: "Niños en una piscina", motivo, modelo: "@cf/m" } } }) as unknown as Estado;

  it("dice la página y el motivo", () => {
    expect(burbujaCritica(conCritica("Habla de la piscina"), 2, es)).toBe("Elegí la foto de la página 5: Habla de la piscina");
  });

  it("recorta un motivo largo y sin crítica dice que está mirando", () => {
    const burbuja = burbujaCritica(conCritica("a".repeat(200)), 2, es);
    expect(burbuja.endsWith("…")).toBe(true);
    expect(burbuja.length).toBeLessThan(130);
    expect(burbujaCritica({} as Estado, 3, es)).toBe("Crítico visual: mirando las fotos del slide 3…");
  });
});
