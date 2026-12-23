/**
 * ajustesRun.ts — Retoques de diseño de un carrusel ya terminado (hoy: el efecto de las letras grandes).
 *
 * No son eventos (los de un run cerrado no se tocan): el backend los guarda junto al run (`GET/PUT
 * /api/runs/{id}/ajustes`, `backend/app/runs/ajustes.py`) y acá se aplican sobre lo que eligió el run, igual en el
 * lienzo que en la exportación, así lo que se ve es lo que se descarga.
 */
import { useCallback, useEffect, useState } from "react";
import type { EfectoTexto } from "../timeline/types.ts";
import type { EleccionPlantilla } from "./usePlantilla.ts";

export type EfectoAjuste = EfectoTexto | "ninguno";
export interface AjustesRun {
  readonly efecto?: EfectoAjuste;
}

/** La elección del run con los ajustes encima («ninguno» = sin efecto). Misma referencia si no hay ajustes. */
export function conAjustes(eleccion: EleccionPlantilla, ajustes: AjustesRun | null): EleccionPlantilla {
  if (!ajustes?.efecto) return eleccion;
  return { ...eleccion, efecto: ajustes.efecto === "ninguno" ? undefined : ajustes.efecto };
}

const url = (runId: string) => `/api/runs/${encodeURIComponent(runId)}/ajustes`;

/** Los ajustes guardados del run; {} si no tiene o si no se pudieron leer (se ve como lo eligió el run). */
export async function pedirAjustes(runId: string, llamar: typeof fetch = fetch): Promise<AjustesRun> {
  try {
    const r = await llamar(url(runId));
    return r.ok ? ((await r.json()) as AjustesRun) : {};
  } catch {
    return {};
  }
}

/** Guarda el efecto nuevo; devuelve los ajustes vigentes o el motivo del rechazo. */
export async function guardarEfecto(
  runId: string, efecto: EfectoAjuste, llamar: typeof fetch = fetch,
): Promise<{ ok: true; ajustes: AjustesRun } | { ok: false; error: string }> {
  try {
    const r = await llamar(url(runId), {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ efecto }),
    });
    const cuerpo = (await r.json().catch(() => ({}))) as AjustesRun & { motivos?: string[] };
    return r.ok ? { ok: true, ajustes: cuerpo } : { ok: false, error: cuerpo.motivos?.join(" · ") ?? `Error ${r.status}` };
  } catch {
    return { ok: false, error: "No hay conexión con el servidor." };
  }
}

/**
 * Los ajustes de un run terminado (null mientras se leen o si no hay run/no terminó) y cómo cambiar el efecto.
 * El cambio se ve al instante; si el servidor lo rechaza, vuelve al anterior y deja el motivo en `error`.
 */
export function useAjustesRun(runId: string | undefined, terminado: boolean) {
  const [ajustes, setAjustes] = useState<AjustesRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!runId || !terminado) return;
    let vivo = true;
    void pedirAjustes(runId).then((a) => vivo && setAjustes(a));
    return () => {
      vivo = false;
    };
  }, [runId, terminado]);
  const cambiarEfecto = useCallback(async (efecto: EfectoAjuste) => {
    if (!runId) return;
    const anterior = ajustes;
    setAjustes({ ...ajustes, efecto });
    setError(null);
    const r = await guardarEfecto(runId, efecto);
    if (r.ok) setAjustes(r.ajustes);
    else {
      setAjustes(anterior);
      setError(r.error);
    }
  }, [runId, ajustes]);
  return { ajustes, error, cambiarEfecto };
}
