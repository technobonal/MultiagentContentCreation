// Tests de version.ts: pestaña vieja → se recarga sola; escribiendo → solo avisa; sin red → no molesta.
import { afterEach, describe, expect, it, vi } from "vitest";
import { HUELLA_PAGINA, estadoVersion, paginaDeUrl, hayEdicionEnCurso, paginaDesactualizada, reiniciarEstadoVersion, revisarVersion } from "./version.ts";

const responde = (cuerpo: unknown, ok = true) =>
  vi.fn(async () => ({ ok, json: async () => cuerpo }) as Response);

// Documento mínimo: el campo con foco y los textareas de la página.
const doc = (activo: Partial<Element & { value: string; type: string }> | null, textos: string[] = []) =>
  ({ activeElement: activo, querySelectorAll: () => textos.map((value) => ({ value })) }) as unknown as Document;

describe("version", () => {
  afterEach(() => {
    vi.useRealTimers();
    reiniciarEstadoVersion();
  });

  it("el build incrusta la huella de los contratos", () => {
    expect(HUELLA_PAGINA).toMatch(/^[0-9a-f]{16}$/);
  });

  it("solo es vieja si el servidor publica OTRA huella", async () => {
    expect(await paginaDesactualizada(responde({ contratos: HUELLA_PAGINA }))).toBe(false);
    expect(await paginaDesactualizada(responde({ contratos: "0000000000000000" }), null)).toBe(true);
    expect(await paginaDesactualizada(responde({}, false))).toBe(false);
    expect(await paginaDesactualizada(vi.fn(async () => Promise.reject(new Error("sin red"))))).toBe(false);
  });

  it("detecta lo escrito que una recarga perdería", () => {
    expect(hayEdicionEnCurso(doc(null))).toBe(false);
    expect(hayEdicionEnCurso(doc({ tagName: "INPUT", type: "text", value: "hola" }))).toBe(true);
    expect(hayEdicionEnCurso(doc({ tagName: "INPUT", type: "checkbox", value: "on" }))).toBe(false);
    expect(hayEdicionEnCurso(doc(null, ["", "  motivo del rechazo "]))).toBe(true);
  });

  it("al día: no hace nada", async () => {
    const recargar = vi.fn();
    expect(await revisarVersion(responde({ contratos: HUELLA_PAGINA }), recargar, doc(null))).toBe(false);
    expect(recargar).not.toHaveBeenCalled();
    expect(estadoVersion()).toBe("al_dia");
  });

  it("escribiendo: solo avisa; si no, se recarga sola tras el cartel", async () => {
    vi.useFakeTimers();
    const recargar = vi.fn();
    const vieja = responde({ contratos: "0000000000000000" });
    const memoria = new Map<string, string>();
    const almacen = { getItem: (k: string) => memoria.get(k) ?? null, setItem: (k: string, v: string) => void memoria.set(k, v) };
    expect(await revisarVersion(vieja, recargar, doc(null, ["texto sin enviar"]), almacen)).toBe(true);
    expect(estadoVersion()).toBe("nueva_disponible");
    expect(recargar).not.toHaveBeenCalled();

    expect(await revisarVersion(vieja, recargar, doc(null), almacen)).toBe(true);
    expect(estadoVersion()).toBe("actualizando");
    vi.runAllTimers();
    expect(recargar).toHaveBeenCalledOnce();
  });

  it("no entra en bucle: si ya se recargó por esa huella y sigue vieja, no recarga y deja ver el error", async () => {
    const almacen = { getItem: () => "0000000000000000|", setItem: vi.fn() };
    const vieja = responde({ contratos: "0000000000000000" });
    expect(await paginaDesactualizada(vieja, almacen)).toBe(false);
    expect(await revisarVersion(vieja, vi.fn(), doc(null), almacen)).toBe(false);
  });

  it("un build nuevo de la página también cuenta, aunque los contratos sean los mismos", async () => {
    expect(paginaDeUrl("http://localhost:8000/assets/index-DN3xIb2G.js")).toBe("index-DN3xIb2G.js");
    expect(paginaDeUrl("http://localhost:5173/src/lib/version.ts")).toBe("");
    const mismo = responde({ contratos: HUELLA_PAGINA, pagina: "index-AAA.js" });
    expect(await paginaDesactualizada(mismo, null, "index-AAA.js")).toBe(false);
    expect(await paginaDesactualizada(mismo, null, "index-BBB.js")).toBe(true);
    expect(await paginaDesactualizada(mismo, null, "")).toBe(false); // desarrollo: no compara la página
    expect(await paginaDesactualizada(responde({ contratos: HUELLA_PAGINA, pagina: null }), null, "index-BBB.js")).toBe(false);
  });
});
