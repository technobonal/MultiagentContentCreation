import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { conPedido, conFotos, estilosQueCombinan, faltaDeFotos, fotosALaVista, fotosDeLaPieza, huecosDelReel, letraGuardada, paraGuardar, prepararFotos, resumenFotos, type PedidoReel } from "./reelAPedido.ts";
import { DescargaDelReel, ElegirReel } from "./ReelAPedido.tsx";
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
  it("muestra los diez diseños, con el que combina ya a la vista y listo para armar", () => {
    const html = renderToStaticMarkup(<ElegirReel runId="run_1" estado={poster()} nombre="póster" inicial={null} onArmar={() => undefined} />);
    for (const f of CATALOGO_ESTILOS) expect(html).toContain(`estilo-reel-muestra--${f.id}`);
    expect(html.match(/diseno-reel--elegido/g)).toHaveLength(1);
    expect(html).not.toMatch(/boton-play" disabled=""/);
    expect(html).toContain("Armar mi Reel");
  });

  it("al volver, recuerda lo elegido", () => {
    const html = renderToStaticMarkup(<ElegirReel runId="run_1" estado={poster()} nombre="póster" inicial={{ estilo: "zine", pista: null }} onArmar={() => undefined} />);
    expect(html).toContain("Collage punk"); // la descripción, solo la del elegido
    expect(html).not.toContain("Manga de acción");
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

  it("marca lo que combina y la foto del póster; la letra y la música quedan para después", () => {
    const html = renderToStaticMarkup(<ElegirReel runId="run_1" estado={conFoto} nombre="póster" inicial={null} onArmar={() => undefined} />);
    expect(html).toContain("Combina con tu póster");
    expect(html).not.toContain("Letras con efecto");
    expect(html).toContain("Las letras y la música las cambias después");
    expect(html).toContain("/api/runs/run_1/imagenes/foto-1");
    expect(html.indexOf("muestra--zine")).toBeLessThan(html.indexOf("muestra--tipografia_cinetica"));
  });

  it("sin foto en la pieza, la línea de fotos lo dice y queda cerrada", () => {
    expect(fotosDeLaPieza(poster())).toEqual([]);
    const html = renderToStaticMarkup(<ElegirReel runId="run_1" estado={poster()} nombre="póster" inicial={null} onArmar={() => undefined} />);
    expect(html).toContain("Sin fotos");
    expect(html).toContain("Cambiar ›");
    expect(html).not.toContain("Tu póster no tiene fotos"); // está en las opciones, que se abren con «Cambiar»
  });

  it("«Sin fotos» saca las imágenes del guion y deja el resto", () => {
    const escena = { tipo: "frase", texto: "Hola", segundos: 2 };
    const guion = { escenas: [{ ...escena, imagen: { src: "x", alt: "y" } }] } as never;
    expect(conFotos(guion, {}).escenas).toEqual([escena]);
    expect(conFotos(guion, undefined)).toBe(guion); // las de la pieza: no se toca
  });
});

describe("las fotos en una línea (DR2)", () => {
  const con = (origen: string, porSlide = {}) => resumenFotos({ origen, porSlide } as never, "carrusel", 6);
  it("resume lo elegido", () => {
    expect(con("pieza")).toBe("Las del carrusel (6)");
    expect(con("ninguna")).toBe("Sin fotos");
    expect(con("pdf")).toContain("PDF");
    expect(con("mias")).toBe("Elige las tuyas");
    expect(con("mias", { 1: "a" })).toBe("1 tuya");
    expect(con("mias", { 1: "a", 2: "b" })).toBe("2 tuyas");
  });
});

describe("fotos del PDF o propias (RV3k)", () => {
  const foto = { src: "/api/runs/run_1/imagenes/reel-1", alt: "Sala" };

  it("cada foto va en su escena y el cierre nunca lleva", () => {
    const guion = { escenas: [{ tipo: "portada" }, { tipo: "frase" }, { tipo: "cierre" }] } as never;
    expect(conFotos(guion, { 2: foto, 3: foto }).escenas).toEqual([{ tipo: "portada" }, { tipo: "frase", imagen: foto }, { tipo: "cierre" }]);
  });

  it("hay un lugar por escena, menos el cierre", () => {
    const textos = { 1: { titulo: "Noche de jazz", cuando: "Sábado 20 h", donde: "Sala Roja" } };
    const e = poster({ lienzo: { fondos: {}, textos, imagenes: {} } });
    expect(huecosDelReel(e).map((h) => h.slide)).toEqual([1, 2, 3]);
  });

  it("los diseños muestran las fotos de la elección antes de armar", () => {
    const e = { origen: "pieza" as const, porSlide: { 2: "sala.jpg" }, sobrePdf: {}, licencia: "" };
    const ver = (x: object, anterior: PedidoReel | null = null) => fotosALaVista({ ...e, ...x }, anterior, (a) => `/f/${a}`);
    expect(ver({})).toBeUndefined();
    expect(ver({ origen: "ninguna" })).toEqual({});
    expect(ver({ origen: "mias" })).toEqual({ 2: { src: "/f/sala.jpg", alt: "" } });
    const pdf = { ...e, origen: "pdf" as const };
    expect(ver(pdf)).toEqual({});
    expect(ver(pdf, { estilo: "zine", pista: null, eleccion: pdf, fotos: { 1: foto } })).toEqual({ 1: foto });
  });

  it("dice qué falta antes de armar", () => {
    const e = { origen: "mias" as const, porSlide: {}, sobrePdf: {}, licencia: "" };
    expect(faltaDeFotos(e)).toBe("Elige al menos una foto");
    expect(faltaDeFotos({ ...e, porSlide: { 1: "sala.jpg" } })).toBeNull();
    expect(faltaDeFotos({ ...e, origen: "pdf" })).toBe("Escribe la licencia de las fotos");
    expect(faltaDeFotos({ ...e, origen: "ninguna" })).toBeNull();
  });

  it("pide al servidor las fotos por escena y muestra su motivo si no puede", async () => {
    let enviado: unknown;
    const llamar = (async (_url: string, init: RequestInit) => {
      enviado = JSON.parse(String(init.body));
      return new Response(JSON.stringify({ fotos: { 2: foto } }));
    }) as typeof fetch;
    const eleccion = { origen: "mias" as const, porSlide: { 2: "sala.jpg" }, sobrePdf: {}, licencia: "" };
    expect(await prepararFotos("run_1", eleccion, 4, llamar)).toEqual({ ok: true, datos: { 2: foto } });
    expect(enviado).toEqual({ origen: "mias", escenas: 4, propias: [{ escena: 2, archivo: "sala.jpg" }] });
    await prepararFotos("run_1", { ...eleccion, origen: "pdf", licencia: "Cedidas" }, 4, llamar);
    expect(enviado).toEqual({ origen: "pdf", escenas: 4, propias: [], licencia: "Cedidas" }); // las de «Mis fotos» no le ganan al PDF
    const rechaza = (async () => new Response(JSON.stringify({ motivos: ["No hay fotos"] }), { status: 422 })) as typeof fetch;
    expect(await prepararFotos("run_1", eleccion, 4, rechaza)).toEqual({ ok: false, error: "No hay fotos" });
  });
});

describe("la letra del Reel guardada con la pieza", () => {
  it("vuelve igual al recargar", () => {
    const letra = { efecto: "lava", efectoEn: ["titulo"] } as const;
    const reel = paraGuardar({ ...letra, efectoEn: [...letra.efectoEn] });
    expect(reel).toEqual({ efecto: "lava", efecto_en: ["titulo"] });
    expect(letraGuardada({ reel })).toEqual(letra);
  });

  it("sin elegir ninguna, manda la del pedido", () => {
    expect(letraGuardada(null)).toBeNull();
    expect(letraGuardada({ efecto: "neon" })).toBeNull();
    expect(paraGuardar({ efecto: undefined, efectoEn: undefined })).toEqual({});
  });
});

describe("RV4: Carrusel + Reel, se elige antes de armarlo", () => {
  const html = (run: object, onVolver?: () => void) => renderToStaticMarkup(
    <ElegirReel runId="run_1" estado={{ ...poster(), run: { ...RUN, ...run } } as unknown as Estado} nombre="carrusel" inicial={null} onArmar={() => undefined} onVolver={onVolver} />);

  it("viene marcado lo del formulario y ya se puede armar", () => {
    const h = html({ reel: "extra", reel_estilo: "zine" });
    expect(h.match(/diseno-reel--elegido/g)).toHaveLength(1);
    expect(h).toContain("Collage punk");
    expect(h).toContain("Armar mi Reel");
    expect(h).not.toContain("Volver a mi Reel"); // todavía no hay ninguno
  });

  it("con un Reel ya armado deja volver a él", () => {
    const h = html({ reel: "extra", reel_estilo: "zine" }, () => undefined);
    expect(h).toContain("Volver a mi Reel");
    expect(h).toContain("Armar otro Reel");
  });
});

describe("DescargaDelReel", () => {
  const ver = (mp4: object) => renderToStaticMarkup(<DescargaDelReel video={{ mp4, descargarMp4: () => undefined } as never} />);
  it("ofrece el MP4 y, mientras se hace, muestra el avance y no deja pedirlo dos veces", () => {
    expect(ver({ fase: "inactivo" })).toContain("⬇ Descargar");
    const html = ver({ fase: "progreso", pct: 40 });
    expect(html).toContain("width:40%");
    expect(html).toContain("disabled");
    expect(ver({ fase: "error", motivos: ["Sin lugar."] })).toContain("Sin lugar.");
  });
  it("si el Reel todavía no está, lo dice y no se puede pedir (RV8)", () => {
    const html = renderToStaticMarkup(<DescargaDelReel video={{ mp4: { fase: "inactivo" }, descargarMp4: () => undefined } as never} espera="Se está armando…" />);
    expect(html).toContain("Se está armando…");
    expect(html).toContain("disabled");
  });
});
