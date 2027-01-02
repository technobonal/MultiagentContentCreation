import { describe, expect, it, vi } from "vitest";
import { ENTREGAS, LICENCIA_FOTOS_PROPIAS, armarEntrada, camposDeEntrega, entregaDe, rotuloGenerar, borrarFoto, disenoDeCarrusel, esCarrusel, estiloPoster, faltantes, iniciarRun, nombrePlantilla, pedirFuentes, rotuloSubmenu, subirFuente, tieneSubmenu } from "./api.ts";
import type { Entrega, Pedido } from "./api.ts";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";
import { ESQUEMAS } from "../lib/esquemas.ts";
import { armarEntrada as armarEntradaReel, dondeVaElCredito, esReelSolo, faltantes as faltantesReel, resumenPedido } from "./api.ts";

const ID_ENTRADA = "https://multiagent.local/contracts/input/input.schema.json";

// El mismo contrato de entrada que valida el backend (contracts/input/input.schema.json).
const ajv = new Ajv2020({ allErrors: true, strictTypes: false, strictRequired: false });
addFormats(ajv);
for (const e of ESQUEMAS) ajv.addSchema(e);
const validarEntrada = ajv.getSchema(ID_ENTRADA)!;
const comprobarEntrada = (dato: unknown) => (validarEntrada(dato) ? [] : (validarEntrada.errors ?? []));

const PEDIDO: Pedido = {
  fuente: "guia.md",
  plantilla: "auto",
  variante: "auto",
  composicion: "auto",
  idioma: "es",
  atribucion: "  Equipo Scrum  ",
  licencia: "Uso interno",
  fotos: "pendiente",
  licenciaFotos: "Fotos propias del autor",
};

const json = (status: number, cuerpo: unknown) =>
  (async () => new Response(JSON.stringify(cuerpo), { status })) as unknown as typeof fetch;

describe("armarEntrada", () => {
  it("SD1f-6: tus fotos van en recursos.imagenes con su slide, en orden", () => {
    const e = armarEntrada({ ...PEDIDO, fotosPorSlide: { 3: "b.png", 1: "a.jpg" } });
    expect(e.recursos).toEqual({
      imagenes: [
        { archivo: "a.jpg", slide: 1, licencia: "Fotos propias" },
        { archivo: "b.png", slide: 3, licencia: "Fotos propias" },
      ],
    });
    expect(comprobarEntrada(e)).toEqual([]);
    expect(armarEntrada({ ...PEDIDO, fotosPorSlide: {} }).recursos).toBeUndefined();
  });

  it("el tipo de publicación viaja en el destino del carrusel y cumple el contrato", () => {
    const e = armarEntrada({ ...PEDIDO, publicacion: "promocion" });
    expect(e.destino).toEqual({ red: "instagram", formato: "carrusel_1080x1350", publicacion: "promocion" });
    expect(comprobarEntrada(e)).toEqual([]);
    expect(armarEntrada(PEDIDO).destino).toEqual({ red: "instagram", formato: "carrusel_1080x1350" });
  });

  it("con plantilla automática solo manda la cifra gigante y limpia los espacios", () => {
    const e = armarEntrada(PEDIDO);
    expect(e).toEqual({
      fuente: { tipo: "documento", referencia: "guia.md", idioma_salida: "es", atribucion: "Equipo Scrum", licencia: "Uso interno" },
      destino: { red: "instagram", formato: "carrusel_1080x1350" },
      diseno: { moldes: ["dato"] },
    });
    expect(comprobarEntrada(e)).toEqual([]);
  });

  it("con plantilla elegida la manda fija y sigue cumpliendo el contrato", () => {
    const e = armarEntrada({ ...PEDIDO, plantilla: "ig_carrusel_pasos_oscuro_6slides", idioma: "pt-BR" });
    expect(e.diseno).toEqual({ moldes: ["dato"], plantilla: { modo: "fijo", valor: "ig_carrusel_pasos_oscuro_6slides" } });
    expect(comprobarEntrada(e)).toEqual([]);
  });
});

describe("submenú de la plantilla", () => {
  const GEO = "ig_carrusel_pasos_geometrica_6slides";

  it("manda la paleta y la forma elegidas y cumple el contrato", () => {
    const e = armarEntrada({ ...PEDIDO, plantilla: GEO, variante: "solar", composicion: "b" });
    expect(e.diseno).toEqual({ moldes: ["dato"], plantilla: { modo: "fijo", valor: GEO }, variante: "solar", composicion: "b" });
    expect(comprobarEntrada(e)).toEqual([]);
  });

  it("«Sin mascota» manda mascota: false y cumple el contrato; «Con Kira» no manda nada", () => {
    const e = armarEntrada({ ...PEDIDO, mascota: false });
    expect(e.diseno).toEqual({ moldes: ["dato"], mascota: false });
    expect(comprobarEntrada(e)).toEqual([]);
    expect(armarEntrada({ ...PEDIDO, mascota: true }).diseno).toEqual({ moldes: ["dato"] });
  });

  it("«automático» no manda nada, y sin plantilla fija tampoco", () => {
    expect(armarEntrada({ ...PEDIDO, plantilla: GEO }).diseno).toEqual({ moldes: ["dato"], plantilla: { modo: "fijo", valor: GEO } });
    expect(armarEntrada({ ...PEDIDO, variante: "solar" }).diseno).toEqual({ moldes: ["dato"] });
  });

  it("TL1: el tamaño de letra viaja si no es la mediana, y de los slides especiales solo queda la cifra gigante", () => {
    const e = armarEntrada({ ...PEDIDO, tamanoLetra: "grande", moldes: ["dato", "lista", "carta"] }); // elección vieja guardada
    expect(e.diseno).toEqual({ moldes: ["dato"], tamano_letra: "grande" });
    expect(comprobarEntrada(e)).toEqual([]);
    expect(armarEntrada({ ...PEDIDO, tamanoLetra: "mediana", moldes: [] }).diseno).toEqual({ moldes: [] });
  });

  it("solo hay submenú si hay más de una opción", () => {
    const base = { id: GEO, descripcion: "", fondos: [], num_slides: 6 };
    expect(tieneSubmenu({ ...base, variantes: [{ id: "a", nombre: "A", colores: [] }] })).toBe(false);
    expect(tieneSubmenu({ ...base, composiciones: [{ id: "a", nombre: "A" }, { id: "b", nombre: "B" }] })).toBe(true);
    expect(rotuloSubmenu({ ...base, variantes: [{ id: "a", nombre: "A", colores: [] }, { id: "b", nombre: "B", colores: [] }] })).toBe("colores");
    expect(rotuloSubmenu({ ...base, composiciones: [{ id: "a", nombre: "A" }, { id: "b", nombre: "B" }] })).toBe("forma");
    expect(tieneSubmenu(undefined)).toBe(false);
  });
});

describe("permiso de fotos", () => {
  const PDF = { ...PEDIDO, fuente: "folleto.pdf" };

  it("un PDF sin decidir no deja lanzar; un MD no pregunta", () => {
    expect(faltantes(PDF).join()).toMatch(/fotos/);
    expect(faltantes(PEDIDO)).toEqual([]);
  });

  it("con permiso manda la licencia de las fotos y cumple el contrato", () => {
    const e = armarEntrada({ ...PDF, fotos: "si", licenciaFotos: " Fotos propias del autor " });
    expect((e.fuente as Record<string, unknown>).licencia_fotos).toBe("Fotos propias del autor");
    expect(comprobarEntrada(e)).toEqual([]);
  });

  it("sin permiso, o si la fuente no es PDF, no manda nada", () => {
    expect((armarEntrada({ ...PDF, fotos: "no" }).fuente as Record<string, unknown>).licencia_fotos).toBeUndefined();
    expect((armarEntrada({ ...PEDIDO, fotos: "si" }).fuente as Record<string, unknown>).licencia_fotos).toBeUndefined();
  });

  it("con permiso pero sin licencia escrita, lo pide", () => {
    expect(faltantes({ ...PDF, fotos: "si", licenciaFotos: "" }).join()).toMatch(/licencia de las fotos/);
  });
});

describe("faltantes", () => {
  it("pide fuente, autor y licencia", () => {
    expect(faltantes({ ...PEDIDO, fuente: "", atribucion: " ", licencia: "" })).toHaveLength(3);
    expect(faltantes(PEDIDO)).toEqual([]);
  });
});

describe("llamadas al backend", () => {
  it("devuelve los motivos del servidor en vez de tirar", async () => {
    const r = await iniciarRun(PEDIDO, json(422, { motivos: ["La fuente no existe."] }));
    expect(r).toEqual({ ok: false, error: "La fuente no existe." });
  });

  it("sin conexión avisa que el backend no responde", async () => {
    const caido = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    const r = await pedirFuentes(caido);
    expect(r.ok).toBe(false);
  });

  it("subir devuelve el nombre final y iniciar el run_id", async () => {
    const archivo = new File(["# hola"], "nota.md");
    expect(await subirFuente(archivo, json(201, { nombre: "nota (2).md" }))).toEqual({ ok: true, datos: "nota (2).md" });
    expect(await iniciarRun(PEDIDO, json(201, { run_id: "run_abc" }))).toEqual({ ok: true, datos: "run_abc" });
  });
});

describe("nombrePlantilla", () => {
  it("toma el estilo del id", () => {
    expect(nombrePlantilla("ig_carrusel_pasos_capsula_6slides")).toBe("Cápsula");
    expect(nombrePlantilla("ig_carrusel_pasos_neon_6slides")).toBe("Neon");
    // Con números en el estilo («y2k») también: antes salía el id entero en la tarjeta.
    expect(nombrePlantilla("ig_carrusel_pasos_y2k_6slides")).toBe("Cromo Y2K");
  });
});

describe("borrarFoto", () => {
  it("manda DELETE con el nombre codificado y acepta 204 sin cuerpo", async () => {
    const llamar = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await borrarFoto("mi foto.jpg", llamar as unknown as typeof fetch)).toEqual({ ok: true, datos: null });
    expect(llamar).toHaveBeenCalledWith("/api/fotos/mi%20foto.jpg", { method: "DELETE" });
  });
});

describe("esCarrusel", () => {
  it("PO1: separa los pósters del catálogo (sin formato = carrusel, como antes)", () => {
    const base = { id: "x", descripcion: "", fondos: [], num_slides: 6 };
    expect(esCarrusel(base)).toBe(true);
    expect(esCarrusel({ ...base, formato: "carrusel_1080x1350" })).toBe(true);
    expect(esCarrusel({ ...base, formato: "poster_4x5", num_slides: 1 })).toBe(false);
  });
});

// PO1-c3 · El póster sale del mismo formulario: plantilla fija de su objetivo, enlace opcional y sin fotos.
describe("estilo del póster (PO1-d2)", () => {
  const base = { id: "x", descripcion: "", fondos: [], num_slides: 1, formato: "poster_4x5" };
  it("sale de la etiqueta de estilo; sin ella es el par de Oscuro", () => {
    expect(estiloPoster({ ...base, etiquetas: ["poster", "evento", "retro"] })).toBe("Retro");
    expect(estiloPoster({ ...base, etiquetas: ["poster", "evento", "oscuro"] })).toBe("Oscuro");
    expect(estiloPoster({ ...base, etiquetas: ["poster", "evento", "geometrico"] })).toBe("Geométrica");
    expect(estiloPoster({ ...base, etiquetas: ["poster", "evento", "kira", "claro"] })).toBe("Aventura Kira");
    // Los estilos propios del póster no son un diseño del carrusel: no se ofrecen (aunque Vanguardia sea oscura).
    expect(disenoDeCarrusel({ ...base, etiquetas: ["poster", "vanguardia", "oscuro"] })).toBeNull();
    expect(disenoDeCarrusel({ ...base, etiquetas: ["poster", "editorial", "collage"] })).toBeNull();
    expect(disenoDeCarrusel({ ...base, etiquetas: ["poster", "foto", "oscuro"] })).toBe("oscuro");
    expect(estiloPoster(base)).toBe("Oscuro");
  });
});

describe("póster", () => {
  const POSTER: Pedido = {
    ...PEDIDO, pieza: "poster", fotos: "pendiente", fotosPorSlide: { 1: "a.jpg" },
    poster: { plantilla: "poster_evento_4x5", formato: "poster_4x5", objetivo: "evento" },
    enlace: " https://ejemplo.org/inscripcion ",
  };

  it("P2: el efecto elegido viaja en el diseño del póster; «Automático» no se manda", () => {
    const e = armarEntrada({ ...POSTER, efecto: "peluche" });
    expect(comprobarEntrada(e)).toEqual([]);
    expect(e.diseno).toEqual({ plantilla: { modo: "fijo", valor: "poster_evento_4x5" }, efecto: "peluche" });
    expect(armarEntrada({ ...POSTER, efecto: "ninguno" }).diseno).toMatchObject({ efecto: "ninguno" });
    expect(armarEntrada({ ...POSTER, efecto: "auto" }).diseno).not.toHaveProperty("efecto");
  });

  it("arma una entrada de póster que cumple el contrato", () => {
    const e = armarEntrada(POSTER);
    expect(comprobarEntrada(e)).toEqual([]);
    expect(e.destino).toEqual({ formato: "poster_4x5", objetivo: "evento" });
    expect(e.diseno).toEqual({ plantilla: { modo: "fijo", valor: "poster_evento_4x5" } });
    // PF1: la foto propia del hueco del póster viaja con su slide (el único) y la licencia de foto propia.
    expect(e.recursos).toEqual({
      enlace: "https://ejemplo.org/inscripcion",
      imagenes: [{ archivo: "a.jpg", slide: 1, licencia: LICENCIA_FOTOS_PROPIAS }],
    });
    expect(comprobarEntrada(armarEntrada({ ...POSTER, enlace: "" }))).toEqual([]);
    expect(armarEntrada({ ...POSTER, enlace: "", fotosPorSlide: {} }).recursos).toBeUndefined();
  });

  it("con un PDF usa su foto solo con permiso; un diseño sin lugar para foto no pregunta", () => {
    const pdf: Pedido = { ...POSTER, fuente: "guia.pdf", fotos: "pendiente" };
    expect(faltantes(pdf).join()).toMatch(/de dónde salen las fotos/);
    expect(faltantes(pdf, false)).toEqual([]);
    const licencia = (p: Pedido) => (armarEntrada(p).fuente as Record<string, unknown>).licencia_fotos;
    expect(licencia({ ...pdf, fotos: "si", licenciaFotos: "Con permiso" })).toBe("Con permiso");
    expect(comprobarEntrada(armarEntrada({ ...pdf, fotos: "si", licenciaFotos: "Con permiso" }))).toEqual([]);
    expect(licencia({ ...pdf, fotos: "no" })).toBeUndefined();
  });

  it("pide un enlace https y el tipo de póster", () => {
    expect(faltantes({ ...POSTER, enlace: "http://ejemplo.org" }).join()).toMatch(/https/);
    expect(faltantes({ ...POSTER, poster: undefined }).join()).toMatch(/qué quieres publicar/);
    expect(faltantes({ ...POSTER, atribucion: "" }).join()).toMatch(/pie del póster/);
  });
});

describe("PO1-c5 · qué se entrega", () => {
  const conEntrega = (base: Pedido, e: Entrega): Pedido => ({ ...base, ...camposDeEntrega(base, e) });

  it("cada entrega se lee igual que se eligió y el estilo elegido se conserva al cambiar", () => {
    for (const { id } of ENTREGAS) expect(entregaDe(conEntrega(PEDIDO, id))).toBe(id);
    const conEstilo = { ...conEntrega(PEDIDO, "carrusel_reel"), video: { estilo: "poster_plano" as const, pista: "funky-pop" } };
    expect(conEntrega(conEstilo, "reel").video).toEqual({ estilo: "poster_plano", pista: "funky-pop" });
    expect(conEntrega(conEstilo, "carrusel").video).toBeUndefined();
  });

  it("la entrada lleva el bloque video que cumple el contrato (música solo si se eligió)", () => {
    const reel = armarEntrada(conEntrega(PEDIDO, "reel"));
    expect(comprobarEntrada(reel)).toEqual([]);
    expect(reel.video).toEqual({ estilo: "tipografia_cinetica", principal: true });
    const conMusica = armarEntrada({ ...conEntrega(PEDIDO, "carrusel_reel"), video: { estilo: "poster_plano", pista: "funky-pop" } });
    expect(conMusica.video).toEqual({ estilo: "poster_plano", musica: { pista: "funky-pop" } });
    expect(comprobarEntrada(conMusica)).toEqual([]);
    expect(armarEntrada(PEDIDO).video).toBeUndefined();
  });

  it("R2: la letra del Reel viaja solo si se eligió (sin valor, la de la pieza)", () => {
    for (const efecto of ["peluche", "ninguno"] as const) {
      const e = armarEntrada({ ...conEntrega(PEDIDO, "carrusel_reel"), video: { estilo: "poster_plano", pista: null, efecto } });
      expect(e.video).toEqual({ estilo: "poster_plano", efecto });
      expect(comprobarEntrada(e)).toEqual([]);
    }
    const lugares = armarEntrada({ ...conEntrega(PEDIDO, "carrusel_reel"), video: { estilo: "poster_plano", pista: null, efecto: "neon", efectoEn: ["cifra"] } });
    expect(lugares.video).toEqual({ estilo: "poster_plano", efecto: "neon", efecto_en: ["cifra"] });
    expect(comprobarEntrada(lugares)).toEqual([]);
  });

  it("póster + Reel: el video viaja con la entrada del póster", () => {
    const poster: Pedido = {
      ...PEDIDO, ...camposDeEntrega(PEDIDO, "poster_reel"),
      poster: { plantilla: "poster_evento_4x5", formato: "poster_4x5", objetivo: "evento" },
    };
    const e = armarEntrada(poster);
    expect(e.destino).toEqual({ formato: "poster_4x5", objetivo: "evento" });
    expect(e.video).toEqual({ estilo: "tipografia_cinetica" });
    expect(comprobarEntrada(e)).toEqual([]);
    expect(rotuloGenerar(entregaDe(poster))).toBe("Generar póster + Reel");
  });
});

// c5-8e · El Reel solo no pide la plantilla del carrusel. RV3f: sí usa las fotos del PDF, con permiso.

describe("Reel solo (c5-8e)", () => {
  const reel = {
    fuente: "folleto.pdf", atribucion: "Autor", licencia: "Uso interno", idioma: "es", plantilla: "capsula",
    variante: "celeste", composicion: "auto", fotos: "pendiente", licenciaFotos: "", pieza: "carrusel",
    fotosPorSlide: { 2: "mia.jpg" }, video: { estilo: "tipografia_cinetica", pista: null }, reelPrincipal: true,
  } as unknown as Parameters<typeof faltantesReel>[0];

  it("RV3f: usa las fotos del PDF solo con el permiso de la persona", () => {
    expect(faltantesReel({ ...reel, fotos: "pendiente" })).toEqual([expect.stringContaining("de dónde salen las fotos")]);
    const con = armarEntradaReel({ ...reel, fotos: "si", licenciaFotos: "Fotos con permiso" });
    expect((con.fuente as Record<string, unknown>).licencia_fotos).toBe("Fotos con permiso");
    expect(con.diseno).toBeUndefined();
  });

  it("con las fotos del PDF decididas no falta nada, y el crédito va al pie del Reel", () => {
    expect(esReelSolo(reel)).toBe(true);
    expect(faltantesReel({ ...reel, fotos: "no" })).toEqual([]);
    expect(dondeVaElCredito(reel)).toBe("el pie del Reel");
    expect(faltantesReel({ ...reel, atribucion: "" })[0]).toContain("el pie del Reel");
  });

  it("sin permiso no manda fotos del PDF, y nunca plantilla; sí sus fotos propias de la portada y las escenas 2 y 3 (c5-8f)", () => {
    const e = armarEntradaReel({ ...reel, fotosPorSlide: { 2: "mia.jpg", 5: "vieja.jpg" } } as typeof reel);
    expect(e.diseno).toBeUndefined();
    expect(e.recursos).toEqual({ imagenes: [expect.objectContaining({ archivo: "mia.jpg", slide: 2 })] });
    expect(armarEntradaReel({ ...reel, fotosPorSlide: {} } as typeof reel).recursos).toBeUndefined();
    expect((e.fuente as Record<string, unknown>).licencia_fotos).toBeUndefined();
    expect(e.video).toMatchObject({ estilo: "tipografia_cinetica", principal: true });
  });

  it("con Carrusel + Reel todo sigue como antes", () => {
    const combo = { ...reel, reelPrincipal: false, fotos: "pendiente" } as typeof reel;
    expect(esReelSolo(combo)).toBe(false);
    expect(faltantesReel(combo).some((f) => f.includes("de dónde salen las fotos"))).toBe(true);
  });
});

describe("resumenPedido (barra fija del ▶)", () => {
  const manga = {
    id: "ig_carrusel_pasos_manga_6slides", descripcion: "", fondos: [], num_slides: 6,
    variantes: [{ id: "neon", nombre: "Neón (violeta y cian)", colores: ["#7C3AED", "#22D3EE"] }],
  };
  it("dice diseño, colores elegidos y cantidad de slides", () => {
    expect(resumenPedido({ ...PEDIDO, plantilla: manga.id, variante: "neon" }, manga)).toBe("Manga · Neón · 6 slides");
  });
  it("con colores automáticos no los nombra; sin diseño, «Diseño automático»", () => {
    expect(resumenPedido({ ...PEDIDO, plantilla: manga.id }, manga)).toBe("Manga · 6 slides");
    expect(resumenPedido(PEDIDO)).toBe("Diseño automático · 6 slides");
  });
  it("suma el Reel cuando va con video", () => {
    const conReel = { ...PEDIDO, ...camposDeEntrega(PEDIDO, "carrusel_reel"), video: { estilo: "poster_plano" as const, pista: null } };
    expect(resumenPedido(conReel)).toBe("Diseño automático · 6 slides + Reel");
  });
});
