// Una ráfaga de eventos no repinta la pantalla una vez por evento, pero nunca se pierde el último.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { suscribirAgrupado } from "./avisosAgrupados.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function montar() {
  let emitir = () => {};
  const bajaReal = vi.fn();
  const aviso = vi.fn();
  const baja = suscribirAgrupado((a) => { emitir = a; return bajaReal; }, aviso);
  return { emitir: () => emitir(), aviso, baja, bajaReal };
}

it("eventos espaciados: un aviso inmediato por cada uno", () => {
  const { emitir, aviso } = montar();
  for (let i = 1; i <= 30; i++) {
    emitir();
    expect(aviso).toHaveBeenCalledTimes(i);
    vi.advanceTimersByTime(40);
  }
});

it("una ráfaga de 111 se junta y avisa el final", () => {
  const { emitir, aviso } = montar();
  for (let i = 0; i < 111; i++) emitir();
  expect(aviso).toHaveBeenCalledTimes(10);
  vi.advanceTimersByTime(20);
  expect(aviso).toHaveBeenCalledTimes(11);
  vi.advanceTimersByTime(500);
  expect(aviso).toHaveBeenCalledTimes(11);
});

it("al darse de baja no queda ningún aviso en camino", () => {
  const { emitir, aviso, baja, bajaReal } = montar();
  for (let i = 0; i < 20; i++) emitir();
  baja();
  vi.advanceTimersByTime(100);
  expect(aviso).toHaveBeenCalledTimes(10);
  expect(bajaReal).toHaveBeenCalledOnce();
});
