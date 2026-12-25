import { describe, expect, it } from "vitest";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import type { Estado } from "../timeline/types.ts";
import { estiloInicial } from "./useEstudioVideo.ts";

describe("estilo con el que abre el estudio del Director", () => {
  it("es el que la persona pidió en el formulario", () => {
    expect(estiloInicial({ run: { reel_estilo: "shonen" } } as unknown as Estado)).toBe("shonen");
  });

  it("sin pedido, es el primero del catálogo", () => {
    expect(estiloInicial({ run: null } as unknown as Estado)).toBe(CATALOGO_ESTILOS[0]!.id);
  });
});
