import { describe, expect, it } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { motivoFoto } from "./posicionAvatar.ts";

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
