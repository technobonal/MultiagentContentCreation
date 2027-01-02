// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { activarMostrarAlAbrir } from "./mostrarAlAbrir.ts";

let apagar: () => void;
beforeEach(() => {
  vi.stubGlobal("requestAnimationFrame", (f: () => void) => (f(), 0));
  Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  apagar = activarMostrarAlAbrir();
});
afterEach(() => { apagar(); vi.unstubAllGlobals(); document.body.innerHTML = ""; });

/** Toca el título de una ficha que ocupa de `top` a `bottom` y devuelve con qué se movió la pantalla. */
function tocar(top: number, bottom: number, abierta = true) {
  document.body.innerHTML = "<details><summary><span>Música</span></summary><p>canciones</p></details>";
  const ficha = document.querySelector("details")!;
  const mover = (ficha.scrollIntoView = vi.fn());
  ficha.getBoundingClientRect = () => ({ top, bottom, height: bottom - top }) as DOMRect;
  ficha.addEventListener("click", (e) => { e.preventDefault(); ficha.open = abierta; });
  document.querySelector("span")!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  return mover;
}

test("si lo que se abre queda abajo, la pantalla baja lo justo", () => {
  expect(tocar(700, 1100)).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
});
test("si es más alta que la pantalla, su título queda arriba", () => {
  expect(tocar(700, 1700)).toHaveBeenCalledWith(expect.objectContaining({ block: "start" }));
});
test("si ya se ve entera, no se mueve", () => expect(tocar(100, 500)).not.toHaveBeenCalled());
test("al cerrarla no se mueve", () => expect(tocar(700, 1100, false)).not.toHaveBeenCalled());
