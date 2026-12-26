// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { armarEntrada, conFotosVigentes, elegirOrigen, faltantes, fotosVigentes, origenDeFotos } from "./api.ts";
import type { Pedido } from "./api.ts";
import { OrigenFotos } from "./OrigenFotos.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const PDF: Pedido = {
  fuente: "folleto.pdf", atribucion: "Autora", licencia: "Uso interno", idioma: "es", plantilla: "auto", variante: "auto",
  composicion: "auto", fotos: "pendiente", licenciaFotos: "Con permiso",
};
const TXT: Pedido = { ...PDF, fuente: "guia.txt" };
const licenciaFotos = (p: Pedido) => (armarEntrada(p).fuente as Record<string, unknown>).licencia_fotos;

afterEach(() => {
  document.body.innerHTML = "";
});

describe("de dónde salen las fotos", () => {
  it("con un PDF nuevo no hay nada marcado y falta decidir; sin PDF, ninguna hasta que ponga alguna", () => {
    expect(origenDeFotos({ ...PDF, origenFotos: "mias" })).toBeNull(); // lo elegido para otra fuente no cuenta
    expect(faltantes(PDF)).toHaveLength(1);
    expect(origenDeFotos(TXT)).toBe("ninguna");
    expect(origenDeFotos({ ...TXT, fotosPorSlide: { 2: "a.jpg" } })).toBe("mias");
    expect(faltantes(TXT)).toEqual([]);
  });

  it("cada opción manda solo lo suyo, y cambiar de opción no borra las fotos cargadas", () => {
    const con = { ...PDF, fotosPorSlide: { 1: "mia.jpg" } };
    const pdf = { ...con, ...elegirOrigen(con, "pdf") };
    const mias = { ...con, ...elegirOrigen(con, "mias") };
    const ninguna = { ...con, ...elegirOrigen(con, "ninguna") };
    expect(licenciaFotos(pdf)).toBe("Con permiso");
    expect(armarEntrada(pdf).recursos).toBeUndefined(); // manda el PDF: la tuya era de antes
    expect(licenciaFotos(mias)).toBeUndefined();
    expect(armarEntrada(mias).recursos).toBeDefined();
    expect(licenciaFotos(ninguna)).toBeUndefined();
    expect(armarEntrada(ninguna).recursos).toBeUndefined();
    expect(ninguna.fotosPorSlide).toEqual({ 1: "mia.jpg" });
    expect(fotosVigentes(ninguna)).toEqual({});
  });

  it("con «Del PDF», una foto recordada de otro trabajo no le gana (run_b88556dc); la que pones ahí, sí", () => {
    const con: Pedido = { ...PDF, fotos: "si", fotosPorSlide: { 1: "vieja.jpg" } };
    expect(fotosVigentes(con)).toEqual({});
    const cambiada = { ...con, ...conFotosVigentes(con, { 2: "nueva.jpg" }) };
    expect(fotosVigentes(cambiada)).toEqual({ 2: "nueva.jpg" });
    expect(cambiada.fotosPorSlide).toEqual({ 1: "vieja.jpg" }); // sigue ahí si vuelve a «Mis fotos»
    expect(fotosVigentes({ ...cambiada, fuente: "otro.pdf" })).toEqual({}); // otra fuente, otra decisión
    const poster: Pedido = { ...cambiada, pieza: "poster", poster: { plantilla: "poster_mensaje_bento_4x5", formato: "poster_4x5", objetivo: "mensaje_central" } };
    expect(armarEntrada(poster).recursos).toBeUndefined();
    expect(licenciaFotos(poster)).toBe("Con permiso");
  });

  it("un permiso negado antes de este cambio sigue valiendo", () => {
    expect(origenDeFotos({ ...PDF, fotos: "no" })).toBe("ninguna");
    expect(origenDeFotos({ ...PDF, fotos: "no", fotosPorSlide: { 2: "a.jpg" } })).toBe("mias");
  });
});

describe("OrigenFotos", () => {
  const montar = (fuente: string, origen: "pdf" | "mias" | "ninguna" | null, onElegir = vi.fn()) => {
    const div = document.createElement("div");
    document.body.appendChild(div);
    act(() => createRoot(div).render(
      <OrigenFotos fuente={fuente} origen={origen} licencia="X" onElegir={onElegir} onLicencia={() => {}}>
        <p className="tira">tira</p>
      </OrigenFotos>,
    ));
    return div;
  };

  it("la tira aparece con «Del PDF» y «Mis fotos»; el permiso, solo con el PDF", () => {
    expect(montar("a.pdf", null).querySelector(".tira")).toBeNull();
    expect(montar("a.pdf", "ninguna").querySelector(".tira")).toBeNull();
    const mias = montar("a.pdf", "mias");
    expect(mias.querySelector(".tira")).not.toBeNull();
    expect(mias.textContent).not.toContain("permiso");
    expect(montar("a.pdf", "pdf").textContent).toContain("tienes permiso");
  });

  it("sin PDF esa tarjeta queda apagada y dice por qué; las otras se pueden tocar", () => {
    const elegir = vi.fn();
    const div = montar("a.txt", "mias", elegir);
    const radios = div.querySelectorAll<HTMLInputElement>("input[type=radio]");
    expect(radios[0]!.disabled).toBe(true);
    expect(div.textContent).toContain("Tu documento no es un PDF");
    act(() => radios[2]!.click());
    expect(elegir).toHaveBeenCalledWith("ninguna");
  });
});
