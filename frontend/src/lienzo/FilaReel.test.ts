// PO1-c5 (c5-3) · La fila del Reel: qué pregunta al servidor, cuándo deja de preguntar y qué dice en cada paso.
import { describe, expect, it, vi } from "vitest";
import { consultarReel, detalleReel, sigueArmando } from "./FilaReel.tsx";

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

  it("dice el paso en palabras, con el porcentaje acotado y una salida si falla", () => {
    expect(detalleReel({ estado: "guion" })).toMatch(/Director/);
    expect(detalleReel({ estado: "render", pct: 45 })).toMatch(/45 %/);
    expect(detalleReel({ estado: "render", pct: 140 })).toMatch(/100 %/);
    expect(detalleReel({ estado: "listo", url: "/x.mp4" })).toMatch(/MP4/);
    expect(detalleReel({ estado: "error", motivos: ["Sin cupo."] })).toBe("Sin cupo.\nPodés armarlo en la pestaña Video.");
  });
});
