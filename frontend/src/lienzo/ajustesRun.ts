/**
 * ajustesRun.ts — Retoques de una pieza ya terminada: el efecto de las letras grandes, la paleta y los textos.
 *
 * No son eventos (los de un run cerrado no se tocan): el backend los guarda junto al run (`GET/PUT
 * /api/runs/{id}/ajustes`, `backend/app/runs/ajustes.py`) y acá se aplican sobre lo que eligió el run, igual en el
 * lienzo que en la exportación, así lo que se ve es lo que se descarga.
 *
 * Corregir un texto no pasa por el revisor (la persona no espera). A cambio, una afirmación que ya no está en el texto
 * corregido deja de contar como respaldada: el sello nunca dice que se comprobó algo que nadie comprobó.
 */
import { useCallback, useEffect, useState } from "react";
import { calcularSello } from "../timeline/reducer.ts";
import type { EfectoTexto, Estado, RegistroLedger } from "../timeline/types.ts";
import type { EdicionEnviada } from "./aprobacion.ts";
import { unirCampos } from "./moldes.ts";
import { localizarAfirmacion } from "./revisor.ts";
import type { EleccionPlantilla } from "./usePlantilla.ts";
import type { Guion } from "@video/guion";
import type { EleccionFotos, FotosReel } from "../video/reelAPedido.ts";

export type EfectoAjuste = EfectoTexto | "ninguno";
/** Paleta del diseño: cambios de color «original de la plantilla -> nuevo» (vacío = la original). */
export interface VarianteAjuste {
  readonly id: string;
  readonly reemplazos: Readonly<Record<string, string>>;
}
export interface AjustesRun {
  readonly efecto?: EfectoAjuste;
  readonly variante?: VarianteAjuste;
  /** Textos corregidos después de aprobar (todos los vigentes). */
  readonly textos?: readonly EdicionEnviada[];
  /** La letra del Reel elegida mirándolo (sin `efecto`, la de la pieza). */
  readonly reel?: LetraReelGuardada;
  /** RV5: el Reel que la persona armó, tal como lo dejó (`video/useReelGuardado.ts`). */
  readonly reel_armado?: ReelArmado;
}
export interface ReelArmado {
  readonly guion: Guion;
  readonly pista: string | null; // la que pidió la persona (null = la elige el Director)
  readonly eleccion?: EleccionFotos;
  readonly fotos?: FotosReel;
}
export interface LetraReelGuardada {
  readonly efecto?: EfectoAjuste;
  readonly efecto_en?: readonly ("titulo" | "cifra" | "cierre")[];
}
/** Lo que se pide cambiar (el servidor recibe solo el id de la paleta). */
export type CambioAjuste = { readonly efecto: EfectoAjuste } | { readonly variante: VarianteAjuste } | { readonly reel: LetraReelGuardada };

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
export function estadoConAjustes(aprobado: Estado, ajustes: AjustesRun | null): Estado {
  const estado = estadoConTextos(aprobado, ajustes);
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

/** El estado con los textos corregidos después de aprobar y el sello al día. Misma referencia si no hay ninguno. */
export function estadoConTextos(estado: Estado, ajustes: AjustesRun | null): Estado {
  if (!ajustes?.textos?.length) return estado;
  const textos: Record<number, Readonly<Record<string, string>>> = { ...estado.lienzo.textos };
  for (const t of ajustes.textos) textos[t.slide] = { ...textos[t.slide], [t.campo]: t.texto };
  const corregidos = [...new Set(ajustes.textos.map((t) => t.slide))];
  const publicado = new Map(corregidos.map((n) => [n, Object.values(unirCampos(textos[n])).join("\n")]));
  const alDia = (e: RegistroLedger["actual"]): RegistroLedger["actual"] => {
    const texto = e.slide === null ? undefined : publicado.get(e.slide);
    return texto === undefined || e.veredicto !== "respaldada" || localizarAfirmacion(texto, e.afirmacion)
      ? e
      : { ...e, veredicto: "no_verificada", cita: null };
  };
  const ledger = Object.fromEntries(
    Object.entries(estado.ledger).map(([id, r]) => [id, { actual: alDia(r.actual), historial: r.historial.map(alDia) }]),
  );
  return {
    ...estado,
    lienzo: { ...estado.lienzo, textos },
    ledger,
    final: estado.final && { ...estado.final, sello: calcularSello(ledger) },
    corregidos,
  };
}

const url = (runId: string) => `/api/runs/${encodeURIComponent(runId)}/ajustes`;

/** Los ajustes guardados del run; {} si no tiene o si no se pudieron leer (se ve como lo eligió el run). */
export async function pedirAjustes(runId: string, llamar: typeof fetch = fetch): Promise<AjustesRun> {
  return leerAjustes(runId, llamar).catch(() => ({}));
}

/** Igual, pero lanza si no se pudieron leer: la descarga no puede salir con un texto que la persona ya corrigió. */
export async function leerAjustes(runId: string, llamar: typeof fetch = fetch): Promise<AjustesRun> {
  const r = await llamar(url(runId));
  if (!r.ok) throw new Error(`Error ${r.status}`);
  return (await r.json()) as AjustesRun;
}

/** Guarda el cambio; devuelve los ajustes vigentes o el motivo del rechazo (`pasajero`: conviene reintentar). */
export async function guardarAjuste(
  runId: string, cambio: CambioAjuste | { readonly textos: readonly EdicionEnviada[] } | { readonly reel_armado: ReelArmado }, llamar: typeof fetch = fetch,
): Promise<{ ok: true; ajustes: AjustesRun } | { ok: false; error: string; pasajero?: boolean }> {
  const cuerpo = "textos" in cambio || "reel" in cambio || "reel_armado" in cambio ? cambio : "efecto" in cambio ? { efecto: cambio.efecto } : { variante: cambio.variante.id };
  try {
    const r = await llamar(url(runId), {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo),
    });
    const datos = (await r.json().catch(() => ({}))) as AjustesRun & { motivos?: string[] };
    if (r.ok) return { ok: true, ajustes: datos };
    return { ok: false, error: datos.motivos?.join(" · ") ?? `Error ${r.status}`, ...(r.status >= 500 ? { pasajero: true } : {}) };
  } catch {
    return { ok: false, error: "No hay conexión con el servidor.", pasajero: true };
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
  /** Guarda correcciones de texto (varias de una vez). Devuelve por qué no se pudo, o null si quedaron guardadas. */
  const corregir = useCallback(async (textos: readonly EdicionEnviada[]): Promise<string | null> => {
    if (!runId) return null;
    const r = await guardarAjuste(runId, { textos });
    if (!r.ok) return r.error.replace(/Edición \d+: /g, ""); // el número es del pedido: a la persona no le dice nada
    setAjustes(r.ajustes);
    return null;
  }, [runId]);
  return { ajustes, error, cambiar, corregir };
}

// «fuente» no entra: en Fidalia es el documento de origen, no la tipografía.
const MOTIVO_DE_DISENO = /\b(colou?r(es)?|cor(es)?|letras?|tipograf|efecto|paletas?|naranja|laranja|tonos?)/i;

/** true si un motivo de rechazo habla del color o de las letras: eso se arregla aprobando y retocando después. */
export const esMotivoDeDiseno = (motivo: string): boolean => MOTIVO_DE_DISENO.test(motivo);
