// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Guion } from "@video/guion";
import { crearEstadoInicial } from "../timeline/reducer.ts";
import type { Estado } from "../timeline/types.ts";
import type { AjustesRun } from "../lienzo/ajustesRun.ts";
import type { PedidoReel } from "./reelAPedido.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { AVISO_REINTENTO, claveReel, paraGuardarReel, reelDeFabrica, reelGuardado, useReelGuardado } from "./useReelGuardado.ts";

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

describe("reelDeFabrica (RV8)", () => {
  const textos = { 1: { titulo: "Eventos de Scrum" }, 2: { cuerpo: "El Daily dura 15 minutos." }, 3: { cuerpo: "La Review mira el producto." }, 4: { cta: "Guárdalo" } };
  const run = { idioma_salida: "es", fuente: { atribucion: "Guía" }, reel: "principal", reel_estilo: "zine", reel_pista: "drama", reel_efecto: "neon" };
  const aprobado = { ...crearEstadoInicial(), run, lienzo: { fondos: {}, imagenes: {}, textos } } as unknown as Estado;
  it("es el Reel que se aprobó, con el estilo, la música y la letra que se pidieron", () => {
    const r = reelDeFabrica(aprobado, {})!;
    expect(r.pedido).toEqual({ estilo: "zine", pista: "drama", efecto: "neon" });
    expect(r.guion.musica).toEqual({ pista: "drama" });
    expect(r.guion.escenas.map((e) => e.texto)).toEqual(["Eventos de Scrum", "El Daily dura 15 minutos.", "La Review mira el producto.", "Guárdalo"]);
  });
  it("manda la letra que se cambió después, y sin textos no hay nada que mostrar", () => {
    expect(reelDeFabrica(aprobado, { reel: { efecto: "lava" } })!.pedido.efecto).toBe("lava");
    expect(reelDeFabrica({ ...aprobado, lienzo: { fondos: {}, imagenes: {}, textos: {} } } as unknown as Estado, {})).toBeNull();
  });
});

describe("useReelGuardado", () => {
  const recuperar = vi.fn(), volverAlAutomatico = vi.fn(), alRecuperar = vi.fn();
  const llamar = vi.fn(async (_u: string, _i?: RequestInit) => new Response("{}"));
  const caja = document.createElement("div");
  let raiz = createRoot(caja);
  const estudio = (guion: Guion | null, fase = "listo") =>
    ({ guion, delDirector: guion !== null, problemas: [], director: { fase }, recuperar, volverAlAutomatico }) as unknown as EstudioVideo;
  function Prueba(p: { ajustes: AjustesRun | null; video: EstudioVideo; pedido: PedidoReel | null; sinTocar?: boolean; titulo?: string; deFabrica?: { guion: Guion; pedido: PedidoReel } | null }) {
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

  it("sin uno guardado muestra el de fábrica, sin guardar nada; si hay guardado, manda ese", async () => {
    const deFabrica = { guion: { ...GUION, atribucion: "Fuente: otra" } as Guion, pedido: PEDIDO };
    await mostrar({ ajustes: {}, video: estudio(null, "inactivo"), pedido: null, sinTocar: true, deFabrica });
    expect(recuperar).toHaveBeenCalledWith(deFabrica.guion);
    await mostrar({ ajustes: {}, video: estudio(deFabrica.guion), pedido: PEDIDO, deFabrica });
    await pasar();
    expect(llamar).not.toHaveBeenCalled();
    act(() => raiz.unmount());
    raiz = createRoot(caja);
    await mostrar({ ajustes: GUARDADO, video: estudio(null, "inactivo"), pedido: null, sinTocar: true, deFabrica });
    expect(recuperar).toHaveBeenLastCalledWith(GUION);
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
    expect(caja.textContent).toBe("No pudimos guardar tu Reel: Sin lugar. Descarga el MP4 para no perderlo.");
    await act(async () => void (await vi.advanceTimersByTimeAsync(60000)));
    expect(llamar).toHaveBeenCalledTimes(1); // un rechazo no se arregla insistiendo
  });

  it("si se corta la conexión, avisa y reintenta hasta guardarlo", async () => {
    llamar.mockRejectedValueOnce(new TypeError("red")).mockResolvedValueOnce(new Response("", { status: 503 }));
    await mostrar({ ajustes: {}, video: estudio(GUION), pedido: PEDIDO });
    await pasar();
    expect(caja.textContent).toBe(AVISO_REINTENTO);
    await act(async () => void (await vi.advanceTimersByTimeAsync(3000)));
    expect(caja.textContent).toBe(AVISO_REINTENTO);
    await act(async () => void (await vi.advanceTimersByTimeAsync(6000)));
    expect(caja.textContent).toBe("");
    await act(async () => void (await vi.advanceTimersByTimeAsync(60000)));
    expect(llamar).toHaveBeenCalledTimes(3);
  });

  it("si mientras tanto cambia el Reel, se guarda solo el nuevo", async () => {
    llamar.mockRejectedValueOnce(new TypeError("red"));
    await mostrar({ ajustes: {}, video: estudio(GUION), pedido: PEDIDO });
    await pasar();
    const otro = { ...GUION, musica: { pista: "drama" } } as Guion;
    await mostrar({ ajustes: {}, video: estudio(otro), pedido: PEDIDO });
    await act(async () => void (await vi.advanceTimersByTimeAsync(60000)));
    expect(llamar).toHaveBeenCalledTimes(2);
    expect(JSON.parse(String(llamar.mock.calls[1]![1]!.body)).reel_armado.guion.musica).toEqual({ pista: "drama" });
    expect(caja.textContent).toBe("");
  });
});
