import { describe, expect, it } from "vitest";
import { avisoDiseno, recomendada } from "./publicacion.ts";

const OSCURO = { id: "oscuro", ideal_para: ["tutorial", "tips"] };
const GEOM = { id: "geometrica", ideal_para: ["marca", "promocion"] };
const MANGA = { id: "manga", ideal_para: ["tutorial", "tips"] };

describe("tipo de publicación", () => {
  it("recomienda solo los diseños que declaran ese tipo", () => {
    expect(recomendada(MANGA, "tutorial")).toBe(true);
    expect(recomendada(MANGA, "promocion")).toBe(false);
    expect(recomendada(MANGA, undefined)).toBe(false);
    expect(recomendada({ id: "x" }, "tips")).toBe(false);
  });

  it("avisa sin bloquear y sugiere el primero recomendado", () => {
    expect(avisoDiseno(MANGA, "promocion", [OSCURO, GEOM, MANGA])).toEqual({ sugerida: GEOM, tipo: "promoción" });
    expect(avisoDiseno(MANGA, "tutorial", [OSCURO, GEOM, MANGA])).toBeNull();
    expect(avisoDiseno(MANGA, undefined, [MANGA])).toBeNull();
    expect(avisoDiseno(undefined, "tips", [MANGA])).toBeNull(); // «Automática»
    expect(avisoDiseno(GEOM, "noticia", [GEOM])).toEqual({ sugerida: undefined, tipo: "noticia" });
  });
});
