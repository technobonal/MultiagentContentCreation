// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Guion } from "@video/guion";
import type { AjustesRun } from "../lienzo/ajustesRun.ts";
import type { PedidoReel } from "./reelAPedido.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { claveReel, paraGuardarReel, reelGuardado, useReelGuardado } from "./useReelGuardado.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const GUION = {
  estilo: "zine", formato: "reel_9x16", marca: "Fidalia", atribucion: "Fuente: Guía",
  escenas: [
    { tipo: "portada", texto: "Eventos de Scrum", segundos: 3 },
    { tipo: "frase", texto: "El Daily dura 15 minutos.", segundos: 4 },
    { tipo: "cierre", texto: "Guárdalo para después", segundos: 3 },
  ],
} as unknown as Guion;
const PEDIDO: PedidoReel = { estilo: "zine", pista: null, eleccion: { origen: "ninguna", porSlide: {}, sobrePdf: {}, licencia: "" }, fotos: {} };
const GUARDADO: AjustesRun = { reel: { efecto: "neon" }, reel_armado: paraGuardarReel(GUION, PEDIDO) };

describe("el Reel guardado con la pieza", () => {
  it("vuelve con su estilo, sus fotos y su letra", () => {
    expect(reelGuardado(GUARDADO)).toEqual({ guion: GUION, pedido: { ...PEDIDO, efecto: "neon" } });
    expect(reelGuardado(null)).toBeNull();
    expect(reelGuardado({})).toBeNull();
  });

  it("uno que esta versión no entiende no se muestra", () => {
    expect(reelGuardado({ reel_armado: { guion: { ...GUION, estilo: "viejo" } as never, pista: null } })).toBeNull();
  });

  it("cambia de clave con la música, no con la letra", () => {
    const k = (g: object) => claveReel(paraGuardarReel({ ...GUION, ...g } as Guion, PEDIDO));
    expect(k({ efecto: "lava" })).toBe(k({}));
    expect(k({ musica: { pista: "drama" } })).not.toBe(k({}));
  });
});

describe("useReelGuardado", () => {
  const recuperar = vi.fn(), volverAlAutomatico = vi.fn(), alRecuperar = vi.fn();
  const llamar = vi.fn(async (_u: string, _i?: RequestInit) => new Response("{}"));
  const caja = document.createElement("div");
  let raiz = createRoot(caja);
  const estudio = (guion: Guion | null, fase = "listo") =>
    ({ guion, delDirector: guion !== null, problemas: [], director: { fase }, recuperar, volverAlAutomatico }) as unknown as EstudioVideo;
  function Prueba(p: { ajustes: AjustesRun | null; video: EstudioVideo; pedido: PedidoReel | null; sinTocar?: boolean; titulo?: string }) {
    return <p>{useReelGuardado({ runId: "run_1", sinTocar: false, alRecuperar, textosPieza: { 1: { titulo: p.titulo ?? "Eventos de Scrum" } }, ...p })}</p>;
  }
  const mostrar = (p: Parameters<typeof Prueba>[0]) => act(async () => raiz.render(<Prueba {...p} />));
  const pasar = () => act(async () => void (await vi.advanceTimersByTimeAsync(400)));

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal("fetch", llamar);
    raiz = createRoot(caja);
  });
  afterEach(() => {
    act(() => raiz.unmount());
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("al abrir la pieza lo muestra, y abrirla no guarda nada", async () => {
    await mostrar({ ajustes: null, video: estudio(null, "inactivo"), pedido: null, sinTocar: true });
    await mostrar({ ajustes: GUARDADO, video: estudio(null, "inactivo"), pedido: null, sinTocar: true });
    expect(recuperar).toHaveBeenCalledWith(GUION);
    expect(alRecuperar).toHaveBeenCalledWith({ ...PEDIDO, efecto: "neon" });
    await mostrar({ ajustes: GUARDADO, video: estudio(GUION), pedido: PEDIDO });
    await pasar();
    expect(llamar).not.toHaveBeenCalled();
  });

  it("se guarda recién cuando el Director termina, y una sola vez", async () => {
    await mostrar({ ajustes: {}, video: estudio(GUION, "trabajando"), pedido: PEDIDO });
    await pasar();
    expect(llamar).not.toHaveBeenCalled();
    await mostrar({ ajustes: {}, video: estudio(GUION), pedido: PEDIDO });
    await pasar();
    await mostrar({ ajustes: {}, video: estudio({ ...GUION }), pedido: { ...PEDIDO } });
    await pasar();
    expect(llamar).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(llamar.mock.calls[0]![1]!.body))).toEqual({ reel_armado: GUARDADO.reel_armado });
  });

  const corregir = async (titulo: string) => {
    await mostrar({ ajustes: GUARDADO, video: estudio(GUION), pedido: PEDIDO });
    await mostrar({ ajustes: { textos: [{ slide: 1, campo: "titulo", texto: titulo }] as never }, titulo, video: estudio(GUION), pedido: PEDIDO });
  };
  it("al corregir un texto, el guion del Director sigue con la frase nueva y se guarda otra vez", async () => {
    await corregir("Los eventos de Scrum");
    expect(volverAlAutomatico).not.toHaveBeenCalled();
    const guion = recuperar.mock.calls[0]![0] as Guion;
    expect(guion.escenas.map((e) => e.texto)).toEqual(["Los eventos de Scrum", ...GUION.escenas.slice(1).map((e) => e.texto)]);
    await mostrar({ ajustes: { textos: [{ slide: 1, campo: "titulo", texto: "Los eventos de Scrum" }] as never }, titulo: "Los eventos de Scrum", video: estudio(guion), pedido: PEDIDO });
    await pasar();
    expect(JSON.parse(String(llamar.mock.calls.at(-1)![1]!.body)).reel_armado.guion.escenas[0].texto).toBe("Los eventos de Scrum");
  });

  it("si con la frase nueva el guion no vale, queda el automático", async () => {
    await corregir("x".repeat(390));
    expect(volverAlAutomatico).toHaveBeenCalledTimes(1);
  });

  it("dice por qué no se pudo guardar", async () => {
    llamar.mockResolvedValueOnce(new Response(JSON.stringify({ motivos: ["Sin lugar."] }), { status: 422 }));
    await mostrar({ ajustes: {}, video: estudio(GUION), pedido: PEDIDO });
    await pasar();
    expect(caja.textContent).toBe("Sin lugar.");
  });
});
