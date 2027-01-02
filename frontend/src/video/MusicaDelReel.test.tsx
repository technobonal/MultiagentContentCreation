// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { pistaPorId } from "@video/sonido/biblioteca";
import MusicaDelReel from "./MusicaDelReel.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("cerrada dice qué suena; abierta deja elegir tipo y canción, o ninguna", async () => {
  const elegir = vi.fn();
  const caja = document.createElement("div");
  const raiz = createRoot(caja);
  await act(async () => raiz.render(<MusicaDelReel pista={pistaPorId("funky-pop")!} sugerida="" elegir={elegir} alEscuchar={() => undefined} />));
  expect(caja.querySelector("summary")!.textContent).toContain("Funky Pop · Energía");
  expect(caja.textContent).not.toContain("Cambiar música"); // ya está a la vista al abrir la tarjeta
  const tocar = (b: Element | undefined) => act(async () => b!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  await tocar([...caja.querySelectorAll(".chip-animo")].find((c) => c.textContent === "Retro"));
  await tocar(caja.querySelector('[data-pista="retro-synths"]')!);
  await tocar(caja.querySelector('[data-pista="ninguna"]')!);
  expect(elegir.mock.calls).toEqual([["retro-synths"], [null]]);
  await act(async () => raiz.unmount());
});

it("marca la elegida, dice cuál quedó y «Listo» cierra la tarjeta", async () => {
  const caja = document.createElement("div");
  const raiz = createRoot(caja);
  const mostrar = (id: string | null) => act(async () => raiz.render(
    <MusicaDelReel pista={id ? pistaPorId(id)! : null} sugerida="" elegir={() => undefined} alEscuchar={() => undefined} />));
  await mostrar("retro-synths");
  const tarjeta = caja.querySelector("details")!;
  tarjeta.open = true;
  expect(caja.querySelectorAll(".pista-musica-puesta")).toHaveLength(1);
  expect(caja.querySelector(".pista-musica.elegida")!.textContent).toContain("✓ Elegida");
  expect(caja.querySelector("[role=status]")!.textContent).toContain("Tu Reel lleva Retro Synths");
  await mostrar(null);
  expect(caja.querySelector("[role=status]")!.textContent).toContain("Tu Reel va sin música");
  await act(async () => caja.querySelector(".musica-lista button")!.dispatchEvent(new MouseEvent("click", { bubbles: true })));
  expect(tarjeta.open).toBe(false);
  await act(async () => raiz.unmount());
});
