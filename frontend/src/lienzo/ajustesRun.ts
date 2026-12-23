/**
 * ajustesRun.ts — Retoques de diseño de un carrusel ya terminado: el efecto de las letras grandes y la paleta.
 *
 * No son eventos (los de un run cerrado no se tocan): el backend los guarda junto al run (`GET/PUT
 * /api/runs/{id}/ajustes`, `backend/app/runs/ajustes.py`) y acá se aplican sobre lo que eligió el run, igual en el
 * lienzo que en la exportación, así lo que se ve es lo que se descarga.
 */
import { useCallback, useEffect, useState } from "react";
import type { EfectoTexto, Estado } from "../timeline/types.ts";
import type { EleccionPlantilla } from "./usePlantilla.ts";

export type EfectoAjuste = EfectoTexto | "ninguno";
/** Paleta del diseño: cambios de color «original de la plantilla -> nuevo» (vacío = la original). */
export interface VarianteAjuste {
  readonly id: string;
  readonly reemplazos: Readonly<Record<string, string>>;
}
export interface AjustesRun {
  readonly efecto?: EfectoAjuste;
  readonly variante?: VarianteAjuste;
}
/** Lo que se pide cambiar (el servidor recibe solo el id de la paleta). */
export type CambioAjuste = { readonly efecto: EfectoAjuste } | { readonly variante: VarianteAjuste };

/** La elección del run con los ajustes encima («ninguno» = sin efecto). Misma referencia si no hay ajustes. */
export function conAjustes(eleccion: EleccionPlantilla, ajustes: AjustesRun | null): EleccionPlantilla {
  if (!ajustes?.efecto && !ajustes?.variante) return eleccion;
  return {
    ...eleccion,
    ...(ajustes.efecto ? { efecto: ajustes.efecto === "ninguno" ? undefined : ajustes.efecto } : {}),
    ...(ajustes.variante ? { reemplazos: ajustes.variante.reemplazos } : {}),
  };
}

const mayus = (m: Readonly<Record<string, string>>) =>
  new Map(Object.entries(m).map(([de, a]) => [de.toUpperCase(), a.toUpperCase()]));

/**
 * El estado con los fondos de los slides en la paleta nueva. Los fondos llegaron en los eventos ya pintados con la
 * paleta del run: cada color se lleva a su original de la plantilla y de ahí al de la paleta elegida. Un color que
 * no es de la paleta queda igual. Misma referencia si no se cambió la paleta.
 */
export function estadoConAjustes(estado: Estado, ajustes: AjustesRun | null): Estado {
  if (!ajustes?.variante) return estado;
  const delRun = mayus(estado.plantilla?.variante?.reemplazos ?? {});
  const original = new Map([...delRun].map(([de, a]) => [a, de]));
  const nueva = mayus(ajustes.variante.reemplazos);
  const fondos = Object.fromEntries(Object.entries(estado.lienzo.fondos).map(([slide, f]) => {
    if (f.tipo !== "color") return [slide, f];
    const base = original.get(f.valor.toUpperCase()) ?? f.valor.toUpperCase();
    return [slide, { ...f, valor: nueva.get(base) ?? base }];
  }));
  return { ...estado, lienzo: { ...estado.lienzo, fondos } };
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

/** Guarda el cambio; devuelve los ajustes vigentes o el motivo del rechazo. */
export async function guardarAjuste(
  runId: string, cambio: CambioAjuste, llamar: typeof fetch = fetch,
): Promise<{ ok: true; ajustes: AjustesRun } | { ok: false; error: string }> {
  const cuerpo = "efecto" in cambio ? { efecto: cambio.efecto } : { variante: cambio.variante.id };
  try {
    const r = await llamar(url(runId), {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
    });
    const datos = (await r.json().catch(() => ({}))) as AjustesRun & { motivos?: string[] };
    return r.ok ? { ok: true, ajustes: datos } : { ok: false, error: datos.motivos?.join(" · ") ?? `Error ${r.status}` };
  } catch {
    return { ok: false, error: "No hay conexión con el servidor." };
  }
}

/**
 * Los ajustes de un run terminado (null mientras se leen o si no hay run/no terminó) y cómo cambiarlos.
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
  const cambiar = useCallback(async (cambio: CambioAjuste) => {
    if (!runId) return;
    const anterior = ajustes;
    setAjustes({ ...ajustes, ...cambio });
    setError(null);
    const r = await guardarAjuste(runId, cambio);
    if (r.ok) setAjustes(r.ajustes);
    else {
      setAjustes(anterior);
      setError(r.error);
    }
  }, [runId, ajustes]);
  return { ajustes, error, cambiar };
}

// «fuente» no entra: en Fidalia es el documento de origen, no la tipografía.
const MOTIVO_DE_DISENO = /\b(colou?r(es)?|cor(es)?|letras?|tipograf|efecto|paletas?|naranja|laranja|tonos?)/i;

/** true si un motivo de rechazo habla del color o de las letras: eso se arregla aprobando y retocando después. */
export const esMotivoDeDiseno = (motivo: string): boolean => MOTIVO_DE_DISENO.test(motivo);
