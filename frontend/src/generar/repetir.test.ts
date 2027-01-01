import { afterEach, describe, expect, it, vi } from "vitest";
import { armarEntrada, type Pedido } from "./api.ts";
import { pedidoDeEntrada, prepararOtraIgual } from "./repetir.ts";

const base: Pedido = {
  fuente: "guia.pdf", plantilla: "auto", variante: "auto", composicion: "auto", idioma: "es", atribucion: "Ana",
  licencia: "CC BY 4.0", fotos: "no", licenciaFotos: "Fotos propias del autor",
};
const casos: Record<string, Pedido> = {
  "carrusel con todo elegido": {
    ...base, plantilla: "ig_manga", variante: "neon", composicion: "b", publicacion: "tips", moldes: [], tamanoLetra: "grande",
    efecto: "ninguno", mascota: false, origenFotos: "mias", fotosPorSlide: { 2: "a.jpg" }, idioma: "pt-BR",
  },
  "carrusel + Reel con fotos del PDF y una propia": {
    ...base, fotos: "si", licenciaFotos: "CC BY", fotosSobrePdf: { fuente: "guia.pdf", porSlide: { 3: "b.png" } },
    video: { estilo: "zine", pista: "p1", efecto: "ninguno" },
  },
  "Reel solo": { ...base, fuente: "guia.txt", fotos: "pendiente", video: { estilo: "cristal", pista: null }, reelPrincipal: true },
  "póster + Reel con enlace": {
    ...base, pieza: "poster", poster: { plantilla: "poster_evento_4x5", formato: "poster_4x5", objetivo: "evento" },
    enlace: "https://ejemplo.com", origenFotos: "mias", fotosPorSlide: { 1: "c.jpg" }, video: { estilo: "acido", pista: null },
  },
};

afterEach(() => vi.unstubAllGlobals());

describe("UF3: hacer otra igual", () => {
  it.each(Object.entries(casos))("%s: el pedido recuperado es el mismo", (_nombre, pedido) => {
    const entrada = JSON.parse(JSON.stringify(armarEntrada(pedido)));
    expect(armarEntrada(pedidoDeEntrada(entrada))).toEqual(entrada);
  });

  it("si su documento ya no está, lo dice y no toca el formulario", async () => {
    const setItem = vi.fn();
    vi.stubGlobal("localStorage", { getItem: () => null, setItem });
    vi.stubGlobal("sessionStorage", { setItem });
    const llamar = (fuentes: string[]) => vi.fn(async (url: string) => new Response(JSON.stringify(
      url === "/api/fuentes" ? { fuentes: fuentes.map((nombre) => ({ nombre })) } : armarEntrada(base)))) as unknown as typeof fetch;
    const falta = await prepararOtraIgual("run_a", llamar(["otra.pdf"]));
    expect(falta.ok ? "" : falta.error).toContain("«guia» ya no está");
    expect(setItem).not.toHaveBeenCalled();
    expect((await prepararOtraIgual("run_a", llamar(["guia.pdf"]))).ok).toBe(true);
    expect(setItem).toHaveBeenCalledWith("nuevo-carrusel-borrador", "1");
  });
});
