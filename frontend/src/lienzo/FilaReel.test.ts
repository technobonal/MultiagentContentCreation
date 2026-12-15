// PO1-c5 (c5-3) · La fila del Reel: qué pregunta al servidor, cuándo deja de preguntar y qué dice en cada paso.
import { describe, expect, it, vi } from "vitest";
import { consultarReel, detalleReel, dondeArmarlo, puedeReintentar, reintentarReel, sigueArmando } from "./FilaReel.tsx";

describe("FilaReel", () => {
  it("pregunta por el Reel del run y devuelve null si el servidor no responde", async () => {
    const ok = vi.fn(async () => ({ ok: true, json: async () => ({ estado: "render", pct: 40 }) }) as Response);
    expect(await consultarReel("run 1", ok)).toEqual({ estado: "render", pct: 40 });
    expect(ok).toHaveBeenCalledWith("/api/runs/run%201/video/auto");
    expect(await consultarReel("r", vi.fn(async () => ({ ok: false }) as Response))).toBeNull();
    expect(await consultarReel("r", vi.fn(async () => Promise.reject(new Error("red"))))).toBeNull();
  });

  it("sigue preguntando solo mientras se arma (o si no hubo respuesta)", () => {
    expect(sigueArmando(null)).toBe(true);
    expect(sigueArmando({ estado: "guion" })).toBe(true);
    expect(sigueArmando({ estado: "render", pct: 10 })).toBe(true);
    expect(sigueArmando({ estado: "listo", url: "/x.mp4" })).toBe(false);
    expect(sigueArmando({ estado: "error" })).toBe(false);
    expect(sigueArmando({ estado: "ninguno" })).toBe(false);
  });

  it("dice el paso en palabras (paso n de 2), con el porcentaje acotado y el motivo si falla", () => {
    expect(detalleReel({ estado: "guion" })).toBe("Paso 1 de 2 · El Director creativo arma el guion…");
    expect(detalleReel({ estado: "render", pct: 45 })).toBe("Paso 2 de 2 · Preparando tu descarga · 45 %");
    expect(detalleReel({ estado: "render", pct: 140 })).toMatch(/100 %/);
    expect(detalleReel({ estado: "listo", url: "/x.mp4" })).toMatch(/MP4/);
    expect(detalleReel({ estado: "error", motivos: ["Sin cupo."] })).toBe("Sin cupo.");
    expect(detalleReel({ estado: "error" })).toBe("No se pudo hacer el Reel.");
  });

  it("dice dónde armarlo con lo que hay en pantalla: el Director (Reel solo) o la pestaña «Video para Reels»", () => {
    expect(dondeArmarlo({ estado: "error", principal: true })).toMatch(/Editarlo con el Director/);
    expect(dondeArmarlo({ estado: "error", principal: false })).toMatch(/«Video para Reels»/);
  });

  it("ofrece «Reintentar» solo con un Reel en error y con intentos", () => {
    expect(puedeReintentar({ estado: "error", reintentos: 2 })).toBe(true);
    expect(puedeReintentar({ estado: "error" })).toBe(true); // sin el dato, decide el servidor
    expect(puedeReintentar({ estado: "error", reintentos: 0 })).toBe(false);
    expect(puedeReintentar({ estado: "render", pct: 10 })).toBe(false);
    expect(puedeReintentar(null)).toBe(false);
  });

  it("pide el reintento con POST y devuelve el motivo si el servidor no lo acepta", async () => {
    const ok = vi.fn(async () => ({ ok: true, json: async () => ({ estado: "guion" }) }) as Response);
    expect(await reintentarReel("run 1", ok)).toBeNull();
    expect(ok).toHaveBeenCalledWith("/api/runs/run%201/video/auto/reintentar", { method: "POST" });
    const tope = vi.fn(async () => ({ ok: false, json: async () => ({ motivos: ["Ya se reintentó 3 veces."] }) }) as Response);
    expect(await reintentarReel("r", tope)).toBe("Ya se reintentó 3 veces.");
    expect(await reintentarReel("r", vi.fn(async () => Promise.reject(new Error("red"))))).toMatch(/conexión/);
  });
});
