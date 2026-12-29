// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import type { Pedido, Plantilla } from "../generar/api.ts";
import { esMiMarca, estiloDeMarca, firmaDe, type Marca } from "./marcaPropia.ts";

const MARCA: Marca = {
  nombre: "Café Luna", usuario: "cafe.luna", plantilla: "ig_carrusel_pasos_kira_6slides", variante: "auto",
  tamano_letra: "grande", efecto: "galaxia", idioma: "pt-BR",
};
const PEDIDO: Pedido = {
  fuente: "guia.txt", atribucion: "Autora", licencia: "Uso interno", idioma: "es", plantilla: "auto", variante: "auto",
  composicion: "b", fotos: "pendiente", licenciaFotos: "Mías",
};
const poster = (id: string, estilo: string, objetivo: string, efectos: string[]): Plantilla => ({
  id, descripcion: "", fondos: [], num_slides: 1, formato: "poster_4x5", tipo_mensaje: objetivo, etiquetas: [estilo],
  efectos: efectos.map((e) => ({ id: e, nombre: e })) as NonNullable<Plantilla["efectos"]>,
});
const POSTERS = [
  poster("evento_oscuro", "oscuro", "evento", ["galaxia"]),
  poster("evento_kira", "kira", "evento", ["marcador"]),
  poster("mensaje_kira", "kira", "mensaje_central", ["galaxia"]),
];
const conMarca = (p: Pedido, m = MARCA): Pedido => ({ ...p, ...estiloDeMarca(p, m, POSTERS) });

describe("la marca en una pieza nueva", () => {
  it("completa el estilo y no toca el documento ni su autor", () => {
    const p = conMarca(PEDIDO);
    expect(p).toMatchObject({ plantilla: MARCA.plantilla, tamanoLetra: "grande", efecto: "galaxia", idioma: "pt-BR", composicion: "auto" });
    expect([p.fuente, p.atribucion]).toEqual(["guia.txt", "Autora"]);
    expect(esMiMarca(PEDIDO, MARCA, POSTERS)).toBe(false);
    expect(esMiMarca(p, MARCA, POSTERS)).toBe(true);
    expect(esMiMarca({ ...p, efecto: "neon" }, MARCA, POSTERS)).toBe(false);
  });

  it("un pedido sin tamaño ni efecto elegidos es igual a una marca con los de siempre", () => {
    const deSiempre: Marca = { ...MARCA, plantilla: "auto", tamano_letra: "mediana", efecto: "auto", idioma: "es" };
    expect(esMiMarca(PEDIDO, deSiempre, POSTERS)).toBe(true);
  });

  it("en el póster usa el mismo diseño para el mismo objetivo, y sin el efecto que ese diseño no tiene", () => {
    const evento: Pedido = { ...PEDIDO, pieza: "poster", poster: { plantilla: "evento_oscuro", formato: "poster_4x5", objetivo: "evento" } };
    const p = conMarca(evento);
    expect([p.poster?.plantilla, p.efecto]).toEqual(["evento_kira", "auto"]);
    expect(esMiMarca(p, MARCA, POSTERS)).toBe(true);
    const mensaje = conMarca({ ...evento, poster: { plantilla: "mensaje_kira", formato: "poster_4x5", objetivo: "mensaje_central" } });
    expect([mensaje.poster?.plantilla, mensaje.efecto]).toEqual(["mensaje_kira", "galaxia"]);
    expect(conMarca(evento, { ...MARCA, plantilla: "auto" }).poster?.plantilla).toBe("evento_oscuro");
  });
});

describe("la firma", () => {
  it("en Instagram va el usuario; en LinkedIn, el nombre; en el idioma de la pieza", () => {
    expect(firmaDe(MARCA, "instagram", "es")).toBe("✨ Sigue a @cafe.luna para ver más.");
    expect(firmaDe(MARCA, "linkedin", "pt-BR")).toBe("✨ Siga Café Luna para ver mais.");
    expect(firmaDe({ ...MARCA, usuario: "" }, "instagram", "es")).toContain("Café Luna");
  });

  it("sin marca, sin cuentas o sin nombre no se inventa nada", () => {
    for (const m of [undefined, null, {}, { ...MARCA, nombre: "", usuario: "" }]) expect(firmaDe(m, "instagram", "es")).toBe("");
    expect(firmaDe({ ...MARCA, nombre: "" }, "linkedin", "es")).toBe("");
  });
});
