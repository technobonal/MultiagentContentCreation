/**
 * mp4.ts — RM1-e · Descargar el video como MP4 (render en el servidor con Remotion).
 *
 * El servidor responde en NDJSON: `espera` (hay otro render en curso) → `progreso` (0-100) → `listo` con la URL,
 * o `error`. Al terminar, el archivo se baja solo; el enlace queda por si hay que volver a bajarlo.
 * Si el guion cambia (otro estilo, el del Director), el estado vuelve a cero: el MP4 era de otro guion.
 */
import { useCallback, useEffect, useReducer, useRef } from "react";
import type { Guion } from "@video/guion";
import { pedirNdjson, type MensajeError } from "../lib/ndjson.ts";

export type MensajeRender =
  | { readonly tipo: "espera" }
  | { readonly tipo: "progreso"; readonly pct: number }
  | { readonly tipo: "listo"; readonly url: string; readonly avisos?: readonly string[]; readonly vence?: string | null };

export type EstadoRender =
  | { readonly fase: "inactivo" }
  | { readonly fase: "espera" }
  | { readonly fase: "progreso"; readonly pct: number }
  | { readonly fase: "listo"; readonly url: string; readonly avisos: readonly string[]; readonly vence?: string | null }
  | { readonly fase: "error"; readonly motivos: readonly string[] };

export const RENDER_INICIAL: EstadoRender = { fase: "inactivo" };

export function reducirRender(e: EstadoRender, m: MensajeRender | MensajeError | { tipo: "reiniciar" }): EstadoRender {
  switch (m.tipo) {
    case "reiniciar":
      return RENDER_INICIAL;
    case "espera":
      return { fase: "espera" };
    case "progreso":
      // El porcentaje nunca retrocede (llegan en orden, pero por las dudas).
      return { fase: "progreso", pct: Math.max(e.fase === "progreso" ? e.pct : 0, Math.min(100, Math.round(m.pct))) };
    case "listo":
      return { fase: "listo", url: m.url, avisos: m.avisos ?? [], ...(m.vence ? { vence: m.vence } : {}) };
    case "error":
      return { fase: "error", motivos: m.motivos.length ? m.motivos : ["No se pudo renderizar el video."] };
  }
}

export const enCurso = (e: EstadoRender) => e.fase === "espera" || e.fase === "progreso";

/** Texto del botón según la fase: siempre dice qué pasa ahora. */
export function textoBoton(e: EstadoRender): string {
  if (e.fase === "espera") return "En la fila del render…";
  if (e.fase === "progreso") return `Renderizando ${e.pct} %`;
  if (e.fase === "listo") return "Descargar de nuevo";
  return "Descargar MP4";
}

function bajar(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
}

export function useDescargaMp4(runId: string | null, guion: Guion | null) {
  const [estado, despachar] = useReducer(reducirRender, RENDER_INICIAL);
  const vigente = useRef(0);
  // Otro guion: el MP4 anterior ya no corresponde (y un render en curso deja de mostrarse).
  useEffect(() => {
    vigente.current += 1;
    despachar({ tipo: "reiniciar" });
  }, [guion]);

  const descargar = useCallback(() => {
    if (!runId || !guion || enCurso(estado)) return;
    if (estado.fase === "listo") return bajar(estado.url);
    const pedido = (vigente.current += 1);
    despachar({ tipo: "progreso", pct: 0 });
    void pedirNdjson<MensajeRender>(`/api/runs/${encodeURIComponent(runId)}/video/mp4`, {
      cuerpo: { guion },
      finales: ["listo"],
      sinConexion: "No se pudo conectar con el servidor.",
      corte: "La conexión se cortó mientras se renderizaba.",
      alMensaje: (m) => {
        if (pedido !== vigente.current) return;
        despachar(m);
        if (m.tipo === "listo") bajar(m.url);
      },
    });
  }, [runId, guion, estado]);

  return { estado, descargar };
}
