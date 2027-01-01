// @vitest-environment happy-dom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { MS_LEER_VEREDICTO, useLienzoDespejado } from "./useLienzoDespejado.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const estado = (seq: number, tipo: string, revision: unknown = {}): Estado =>
  ({ ultimoSeq: seq, eventos: [{ seq, tipo }], agentes: { a: { tipo, seq } }, revision, decision: null, final: null }) as unknown as Estado;

it("despeja al pedir la decisión, muestra el trabajo de una re-verificación y vuelve a despejar", () => {
  let visto = false;
  const Sonda = ({ e }: { e: Estado }) => ((visto = useLienzoDespejado(e)), null);
  const raiz = createRoot(document.createElement("div"));
  const ver = (e: Estado) => act(() => raiz.render(createElement(Sonda, { e })));

  ver(estado(3, "texto_propuesto", null));
  act(() => void vi.advanceTimersByTime(MS_LEER_VEREDICTO * 2));
  expect(visto).toBe(false); // generando: nunca se despeja por silencio
  ver(estado(4, "aprobacion_solicitada"));
  expect(visto).toBe(true);
  ver(estado(5, "verificacion_fidelidad"));
  expect(visto).toBe(false);
  act(() => void vi.advanceTimersByTime(MS_LEER_VEREDICTO));
  expect(visto).toBe(true);
  ver(estado(6, "verificacion_fidelidad"));
  expect(visto).toBe(false);
  act(() => raiz.unmount());
});
