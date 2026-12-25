import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { conPedido, estilosQueCombinan, fotosDeLaPieza, sinImagenes } from "./reelAPedido.ts";
import { ElegirReel } from "./ReelAPedido.tsx";
import { citaDeEscena } from "./reelEnVivo.ts";
import { estiloInicial } from "./useEstudioVideo.ts";

const RUN = { idioma_salida: "es", fuente: { tipo: "documento", atribucion: "Guía", licencia: "uso_interno" } };
const poster = (extra: object = {}) => ({ ...crearEstadoInicial(), run: RUN, ...extra }) as unknown as Estado;

describe("conPedido (RV3i)", () => {
  it("sin pedido, el estado queda igual", () => {
    const e = poster();
    expect(conPedido(e, null)).toBe(e);
  });

  it("lo elegido manda como si se hubiera pedido en el formulario", () => {
    const e = conPedido(poster(), { estilo: "zine", pista: null, efecto: "peluche", efectoEn: ["titulo"] });
    expect(estiloInicial(e)).toBe("zine");
    expect(e.run).toMatchObject({ reel_efecto: "peluche", reel_efecto_en: ["titulo"] });
  });

  it("volver a «Como la pieza» borra la letra del pedido anterior", () => {
    const antes = conPedido(poster(), { estilo: "zine", pista: null, efecto: "neon" });
    expect(conPedido(antes, { estilo: "zine", pista: null }).run?.reel_efecto).toBeUndefined();
  });
});

describe("ElegirReel (RV3i)", () => {
  it("muestra todos los estilos, sin ninguno elegido, y no deja armar todavía", () => {
    const html = renderToStaticMarkup(<ElegirReel estado={poster()} poster inicial={null} onArmar={() => undefined} />);
    for (const f of CATALOGO_ESTILOS) expect(html).toContain(`estilo-reel-muestra--${f.id}`);
    expect(html).not.toContain("estilo-reel-elegido");
    expect(html).toMatch(/boton-play" disabled=""/);
    expect(html).toContain("Elige un estilo para empezar");
  });

  it("al volver, recuerda lo elegido", () => {
    const html = renderToStaticMarkup(<ElegirReel estado={poster()} poster inicial={{ estilo: "zine", pista: null }} onArmar={() => undefined} />);
    expect(html).toContain("estilo-reel-elegido");
    expect(html).toContain("Armar mi Reel");
  });
});

describe("sello en el Reel de un póster (RV3i)", () => {
  const e = poster({
    ledger: { a: { actual: { slide: 1, afirmacion: "Sábado 14 de marzo, 20 h", veredicto: "respaldada", cita: { fragmento: "El sábado 14 de marzo a las 20 h" } }, historial: [] } },
  });
  it("va en la escena que dice el dato, no en la primera", () => {
    expect(citaDeEscena(e, 1, "Noche de jazz")).toBeNull();
    expect(citaDeEscena(e, 3, "Sábado 14 de marzo, 20 h")).toBe("El sábado 14 de marzo a las 20 h");
  });
});

describe("el Reel arranca como la pieza (RV3j)", () => {
  it("cada diseño del catálogo tiene estilos que combinan, y existen", () => {
    const ids = Object.keys(import.meta.glob("../../../templates/catalog/*/*.json")).map((r) => r.split("/").at(-2)!);
    expect(ids.length).toBeGreaterThan(40);
    for (const id of ids) {
      const estilos = estilosQueCombinan(id);
      expect(estilos.length, id).toBeGreaterThan(0);
      for (const e of estilos) expect(CATALOGO_ESTILOS.map((f) => f.id)).toContain(e);
    }
    expect(estilosQueCombinan("poster_evento_manga_4x5")[0]).toBe("shonen");
    expect(estilosQueCombinan("ig_carrusel_pasos_geometrica_6slides")[0]).toBe("poster_plano");
  });

  const imagenes = { 1: { foto: { referencia: "foto-1", texto_alternativo: "Sala" } } };
  const conFoto = poster({ runId: "run_1", lienzo: { fondos: {}, textos: {}, imagenes }, plantilla: { plantilla_id: "poster_evento_collage_4x5", efecto: "neon" } });

  it("marca lo que combina, la letra y la foto del póster", () => {
    const html = renderToStaticMarkup(<ElegirReel estado={conFoto} poster inicial={null} onArmar={() => undefined} />);
    expect(html).toContain("Combina con tu póster");
    expect(html).toContain("Como el póster (Neón)");
    expect(html).toContain("/api/runs/run_1/imagenes/foto-1");
    expect(html.indexOf("muestra--zine")).toBeLessThan(html.indexOf("muestra--tipografia_cinetica"));
  });

  it("sin foto en la pieza, la tarjeta queda apagada y dice por qué", () => {
    expect(fotosDeLaPieza(poster())).toEqual([]);
    const html = renderToStaticMarkup(<ElegirReel estado={poster()} poster inicial={null} onArmar={() => undefined} />);
    expect(html).toContain("Tu póster no tiene fotos");
  });

  it("«Sin fotos» saca las imágenes del guion y deja el resto", () => {
    const escena = { tipo: "frase", texto: "Hola", segundos: 2 };
    expect(sinImagenes({ escenas: [{ ...escena, imagen: { src: "x", alt: "y" } }] } as never).escenas).toEqual([escena]);
  });
});
