// @vitest-environment happy-dom
// Ningún Reel arranca solo: quieto en su portada hasta que la persona toca ▶ (pedido de Frank, 2027-01-01).
import { act, useImperativeHandle, type Ref } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { ReproductorReel } from "./ReproductorReel.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const { props, llamadas, oyentes } = vi.hoisted(() => ({
  props: [] as Record<string, unknown>[], llamadas: [] as string[], oyentes: new Map<string, () => void>(),
}));
vi.mock("@remotion/player", () => ({
  Player: ({ ref, ...p }: { ref: Ref<unknown> }) => {
    props.push(p);
    useImperativeHandle(ref, () => ({
      addEventListener: (que: string, f: () => void) => oyentes.set(que, f),
      removeEventListener: (que: string) => oyentes.delete(que),
      seekTo: (n: number) => llamadas.push(`ir ${n}`),
      play: () => { llamadas.push("play"); oyentes.get("play")?.(); },
    }), []);
    return null;
  },
}));
vi.mock("@video/Video", () => ({ Video: () => null }));

const GUION = { estilo: "zine", escenas: [{ tipo: "portada", texto: "Hola", segundos: 3 }, { tipo: "cierre", texto: "Chau", segundos: 3 }] } as never;

it("muestra la portada con ▶, y al tocarlo va desde el principio con sus controles", async () => {
  const caja = document.createElement("div");
  const raiz = createRoot(caja);
  await act(async () => raiz.render(<ReproductorReel guion={GUION} />));
  expect(props.at(-1)).toMatchObject({ initialFrame: 45, controls: false });
  expect(props.at(-1)!.autoPlay).toBeUndefined();
  expect(llamadas).toEqual([]);
  await act(async () => caja.querySelector<HTMLButtonElement>('[aria-label="Reproducir el Reel"]')!.click());
  expect(llamadas).toEqual(["ir 0", "play"]);
  expect(caja.querySelector("button")).toBeNull();
  expect(props.at(-1)).toMatchObject({ controls: true });
  // Al terminar no vuelve a empezar: queda en la portada, con su ▶.
  expect(props.at(-1)!.loop).toBeUndefined();
  await act(async () => oyentes.get("ended")!());
  expect(llamadas).toEqual(["ir 0", "play", "ir 45"]);
  expect(caja.querySelector("button")).not.toBeNull();
  await act(async () => raiz.unmount());
});
