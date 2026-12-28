// @vitest-environment happy-dom
/** E1 · El ejemplo de un toque cuenta, en orden, que un dato falso se frena, se corrige y queda listo. */
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { cargarGrabacion } from "../lib/grabacion.ts";
import { crearEstadoInicial, reducir, reducirTodos } from "../timeline/reducer.ts";
import { GRABACION_EJEMPLO, relato, TarjetaEjemplo, VerEjemplo } from "./Ejemplo.tsx";
import { runDeHash } from "./navegacion.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const { eventos } = cargarGrabacion(GRABACION_EJEMPLO);

it("el relato sigue a la grabación", () => {
  let estado = crearEstadoInicial();
  const titulos: string[] = [];
  for (const e of eventos) {
    estado = reducir(estado, e);
    const { titulo } = relato(estado);
    if (titulos.at(-1) !== titulo) titulos.push(titulo);
  }
  expect(titulos).toEqual([
    "De un documento a un carrusel", "El revisor compara", "¡Alto! El documento no dice eso", "Dato corregido", "Listo para publicar",
  ]);
});

it("termina con los 5 slides escritos y la cifra del documento", () => {
  const { textos } = reducirTodos(crearEstadoInicial(), eventos).lienzo;
  expect(Object.keys(textos)).toEqual(["1", "2", "3", "4", "5"]);
  expect(textos[3]).toMatchObject({ numero: "6", cuerpo: "La albahaca necesita al menos 6 horas de sol al día." });
});

it("el acceso lleva a su dirección (que no es un run) y al final se puede crear o repetir", () => {
  const caja = document.createElement("div");
  const raiz = createRoot(caja);
  act(() => raiz.render(<VerEjemplo primeraVez alSalir={() => {}} />));
  expect(runDeHash(caja.querySelector("a")!.getAttribute("href")!)).toBe("");
  const crear = vi.fn();
  const repetir = vi.fn();
  act(() => raiz.render(<TarjetaEjemplo estado={reducirTodos(crearEstadoInicial(), eventos)} onCrear={crear} onRepetir={repetir} />));
  act(() => caja.querySelectorAll("button").forEach((b) => b.click()));
  expect(crear).toHaveBeenCalledOnce();
  expect(repetir).toHaveBeenCalledOnce();
  act(() => raiz.unmount());
});
