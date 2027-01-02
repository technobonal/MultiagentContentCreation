import { describe, expect, it } from "vitest";
import { avisoDiseno, recomendada, rotuloPieza } from "./publicacion.ts";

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

describe("rotuloPieza", () => {
  it("el póster dice su tipo por la plantilla, también en los ya hechos", () => {
    expect(rotuloPieza("Póster", { plantilla: "poster_promo_bento_4x5" })).toBe("Póster · Promoción");
    expect(rotuloPieza("Póster", { plantilla: "poster_evento_4x5" })).toBe("Póster · Evento");
    expect(rotuloPieza("Póster", { plantilla: "poster_mensaje_kira_4x5" })).toBe("Póster · Mensaje central");
    expect(rotuloPieza("Póster", { plantilla: "poster_foto_titulo_4x5" })).toBe("Póster · Mensaje central");
  });
  it("el carrusel y el Reel, por lo que se quiso publicar; sin elegir, solo la pieza", () => {
    expect(rotuloPieza("Carrusel", { publicacion: "tips", plantilla: "ig_carrusel_pasos_manga_6slides" })).toBe("Carrusel · Tips y datos");
    expect(rotuloPieza("Reel", { publicacion: "promocion" })).toBe("Reel · Promoción");
    expect(rotuloPieza("Carrusel", {})).toBe("Carrusel");
  });
});
