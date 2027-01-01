// @vitest-environment happy-dom
import { expect, it, vi } from "vitest";
import { avisarEnPestana } from "./avisoEnPestana.ts";

it("avisa en el título solo si no está mirando, y lo devuelve al volver", () => {
  document.title = "Fidalia";
  const oculta = vi.spyOn(document, "hidden", "get").mockReturnValue(false);
  avisarEnPestana("Lista");
  expect(document.title).toBe("Fidalia");
  oculta.mockReturnValue(true);
  avisarEnPestana("Lista");
  expect(document.title).toBe("● Lista");
  oculta.mockReturnValue(false);
  document.dispatchEvent(new Event("visibilitychange"));
  expect(document.title).toBe("Fidalia");
});
