// @vitest-environment happy-dom
/** Las letras del Reel se cambian mirándolo (2026-12-25: el panel del carrusel aparecía en la pestaña del Reel y no hacía nada ahí). */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { LetrasDelReel } from "../generar/PasoVideo.tsx";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import { conLetra } from "./guionDesdeEstado.ts";
import { conLetraReel } from "./reelAPedido.ts";
import { escenaEnCuadro } from "./reelEnVivo.ts";
import type { Guion } from "@video/guion";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const estado = { ...crearEstadoInicial(), run: { idioma_salida: "es" }, plantilla: { plantilla_id: "x", efecto: "peluche" } } as unknown as Estado;
const guion = { escenas: [] } as unknown as Guion;

it("la letra elegida llega al guion del Reel, y «Como el carrusel» vuelve a la de la pieza", () => {
  expect(conLetra(guion, conLetraReel(estado, null)).efecto).toBe("peluche");
  expect(conLetra(guion, conLetraReel(estado, { efecto: "lava", efectoEn: ["titulo"] }))).toMatchObject({ efecto: "lava", efecto_en: ["titulo"] });
  expect(conLetra(guion, conLetraReel(estado, { efecto: "ninguno" })).efecto).toBeUndefined();
  expect(conLetra(guion, conLetraReel(estado, {})).efecto).toBe("peluche");
});

it("tocar un efecto lo avisa, y dice cuál tiene la pieza", () => {
  const alCambiar = vi.fn();
  const caja = document.createElement("div");
  document.body.append(caja);
  const raiz = createRoot(caja);
  act(() => raiz.render(
    <LetrasDelReel titulo="Letras del Reel" abierta={false} principal={false} pieza={{ nombre: "carrusel", efecto: "peluche" }}
      video={{ estilo: "zine", pista: null }} onCambiar={alCambiar} />,
  ));
  expect(caja.querySelector("summary")!.textContent).toBe("Letras del ReelComo el carrusel (Peluche)");
  const lava = Array.from(caja.querySelectorAll("label")).find((l) => l.textContent?.endsWith("Lava"))!;
  act(() => lava.querySelector("input")!.click());
  expect(alCambiar).toHaveBeenCalledWith(expect.objectContaining({ efecto: "lava" }));
  act(() => raiz.unmount());
});

it("la miniatura marcada es la de la escena que se ve", () => {
  const llegadas = [0, 90, 180];
  expect([0, 89, 90, 179, 180, 999].map((c) => escenaEnCuadro(llegadas, c))).toEqual([0, 0, 1, 1, 2, 2]);
  expect(escenaEnCuadro([], 10)).toBe(0);
});
