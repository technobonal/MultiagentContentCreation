import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { conPedido } from "./reelAPedido.ts";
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
    const html = renderToStaticMarkup(<ElegirReel poster inicial={null} onArmar={() => undefined} />);
    for (const f of CATALOGO_ESTILOS) expect(html).toContain(`estilo-reel-muestra--${f.id}`);
    expect(html).not.toContain("estilo-reel-elegido");
    expect(html).toMatch(/boton-play" disabled=""/);
    expect(html).toContain("Elige un estilo para empezar");
  });

  it("al volver, recuerda lo elegido", () => {
    const html = renderToStaticMarkup(<ElegirReel poster inicial={{ estilo: "zine", pista: null }} onArmar={() => undefined} />);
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
