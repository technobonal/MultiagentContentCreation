/**
 * FilaReel.tsx — PO1-c5 (c5-3) · El Reel pedido en el formulario, como una fila más de «Descargar para publicar».
 *
 * El backend lo hace solo al aprobar (c5-2); esta fila pregunta cómo va (`GET /api/runs/{id}/video/auto`) cada
 * 2 s mientras se arma y muestra el paso en palabras: «El Director arma el guion» → «Renderizando 45 %» → ⬇ MP4.
 * Design thinking: la persona no tiene que ir a otra pestaña ni esperar mirando; la fila avisa sola cuando está.
 * Con «Reel» solo (principal), la fila va primero: es lo que vino a buscar.
 * Si falla o no se puede (modo relleno), la fila lo dice y dice dónde armarlo a mano (`dondeArmarlo`).
 * Pantalla de descarga (2026-12-15): el progreso va en pasos («Paso 2 de 2 · Preparando tu descarga · 45 %») y, si el
 * Reel falló, «↻ Reintentar» lo vuelve a hacer (`POST …/video/auto/reintentar`, hasta 3 veces por run).
 */
import { useCallback, useEffect, useState } from "react";
import { textoVence } from "../video/vencimiento.ts";

export interface EstadoReel {
  readonly estado: "ninguno" | "guion" | "render" | "listo" | "error" | "vencido";
  readonly principal?: boolean;
  readonly pct?: number;
  readonly url?: string | null;
  readonly motivos?: readonly string[];
  /** Lo que la revisión previa al MP4 vio para mirar (texto cortado, encimado…). */
  readonly avisos?: readonly string[];
  /** Cuántas veces más se puede tocar «Reintentar» (el servidor pone el tope). */
  readonly reintentos?: number;
  /** Cuándo se borra el video de la nube (ISO). */
  readonly vence?: string | null;
}

type Llamar = (url: string, init?: RequestInit) => Promise<Response>;

const ESPERA_MS = 2000;

/** Cómo va el Reel; `null` si el servidor no respondió (se vuelve a preguntar). */
export async function consultarReel(runId: string, llamar: Llamar = fetch): Promise<EstadoReel | null> {
  try {
    const r = await llamar(`/api/runs/${encodeURIComponent(runId)}/video/auto`);
    return r.ok ? ((await r.json()) as EstadoReel) : null;
  } catch {
    return null;
  }
}

/** Sigue preguntando mientras el Reel se está armando (o si el servidor no respondió). */
export function sigueArmando(e: EstadoReel | null): boolean {
  return e === null || e.estado === "guion" || e.estado === "render";
}

/** El texto de la fila: qué pasa ahora, en palabras. */
export function detalleReel(e: EstadoReel): string {
  switch (e.estado) {
    case "guion":
      return "Paso 1 de 2 · El Director creativo arma el guion…";
    case "render":
      return `Paso 2 de 2 · Preparando tu descarga · ${Math.max(0, Math.min(100, e.pct ?? 0))} %`;
    case "listo":
      return `MP4 · 9:16\n${e.avisos?.length ? `Mira antes de publicar: ${e.avisos[0]}` : "Instagram, TikTok, Shorts"}${e.vence ? `\n${textoVence(e.vence)}` : ""}`;
    default:
      return e.motivos?.[0] ?? "No se pudo hacer el Reel.";
  }
}

/** Dónde armar el Reel a mano, con lo que la persona TIENE en pantalla: con «Reel» solo no hay pestañas (está el
 * botón del Director); con Pieza + Reel, la pestaña se llama «Video para Reels». */
export function dondeArmarlo(e: EstadoReel): string {
  return e.principal ? "Ármalo con «✎ Editarlo con el Director»." : "Ármalo en la pestaña «Video para Reels».";
}

/** ¿El Reel no está y se puede volver a hacer? (falló, o se borró al vencer) */
export function sinReel(e: EstadoReel | null): boolean {
  return e?.estado === "error" || e?.estado === "vencido";
}

/** El botón para volver a pedirlo, según por qué no está. */
export function textoReintento(e: EstadoReel, reintentando: boolean): string {
  if (e.estado === "vencido") return reintentando ? "Pidiéndolo…" : "↻ Volver a hacerlo";
  return reintentando ? "Reintentando…" : "↻ Reintentar";
}

/** ¿Se puede ofrecer «Reintentar»? Solo si no hay Reel y con intentos (sin el dato, el servidor decide). */
export function puedeReintentar(e: EstadoReel | null): boolean {
  return sinReel(e) && (e?.reintentos ?? 1) > 0;
}

/** Pide volver a hacer el Reel. Devuelve el motivo si el servidor no lo aceptó (o `null` si sí). */
export async function reintentarReel(runId: string, llamar: Llamar = fetch): Promise<string | null> {
  try {
    const r = await llamar(`/api/runs/${encodeURIComponent(runId)}/video/auto/reintentar`, { method: "POST" });
    if (r.ok) return null;
    const cuerpo = (await r.json().catch(() => null)) as { motivos?: string[] } | null;
    return cuerpo?.motivos?.[0] ?? "No se pudo reintentar. Prueba de nuevo en un momento.";
  } catch {
    return "Sin conexión con el servidor. Prueba de nuevo en un momento.";
  }
}

/**
 * «↻ Reintentar»: pide el reintento y, si el servidor lo acepta, sube `intento` para que `useReelAuto` vuelva a
 * preguntar cómo va (había dejado de hacerlo al ver el error). `aviso` = por qué no se pudo (tope, sin conexión).
 */
export function useReintentoReel(runId: string, llamar: Llamar = fetch) {
  const [intento, setIntento] = useState(0);
  const [reintentando, setReintentando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);
  const reintentar = useCallback(async () => {
    setReintentando(true);
    setAviso(null);
    const motivo = await reintentarReel(runId, llamar);
    setReintentando(false);
    if (motivo) setAviso(motivo);
    else setIntento((i) => i + 1);
  }, [runId, llamar]);
  return { intento, reintentar, reintentando, aviso };
}

/** Cómo va el Reel automático de este run (pregunta cada 2 s mientras se arma). `null` = todavía no se sabe.
 * Cambiar `intento` (tras «Reintentar») lo hace volver a preguntar. */
export function useReelAuto(runId: string, llamar: Llamar = fetch, intento = 0): EstadoReel | null {
  const [reel, setReel] = useState<EstadoReel | null>(null);
  useEffect(() => {
    let vivo = true;
    let espera: ReturnType<typeof setTimeout> | undefined;
    async function preguntar() {
      const e = await consultarReel(runId, llamar);
      if (!vivo) return;
      if (e) setReel(e);
      if (sigueArmando(e)) espera = setTimeout(() => void preguntar(), ESPERA_MS);
    }
    void preguntar();
    return () => {
      vivo = false;
      clearTimeout(espera);
    };
  }, [runId, llamar, intento]);
  return reel;
}

export function IconoReel() {
  return (
    <svg width={24} height={24} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round">
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M10.5 9.5v5l4-2.5z" fill="currentColor" />
    </svg>
  );
}

export function FilaReel({ runId, llamar = fetch }: { runId: string; llamar?: Llamar }) {
  const { intento, reintentar, reintentando, aviso } = useReintentoReel(runId, llamar);
  const reel = useReelAuto(runId, llamar, intento);
  if (!reel || reel.estado === "ninguno" && !reel.motivos) return null;
  const clase = `destino destino--reel${reel.principal ? " destino--primero" : ""}`;
  const contenido = (accion: string, busy = false) => (
    <>
      <span className="destino-icono">
        <IconoReel />
      </span>
      <span className="destino-texto">
        <span className="destino-nombre">Reel</span>
        <span className="destino-detalle" id="destino-reel">
          {reel.estado === "ninguno" || (sinReel(reel) && !puedeReintentar(reel))
            ? `${detalleReel({ ...reel, estado: "error" })}\n${dondeArmarlo(reel)}`
            : detalleReel(reel)}
        </span>
        {aviso && <span className="destino-detalle destino-aviso" role="alert">{aviso}</span>}
        {reel.estado === "render" && (
          <span className="destino-progreso" aria-hidden="true">
            <span style={{ width: `${reel.pct ?? 0}%` }} />
          </span>
        )}
      </span>
      {accion && <span className={busy ? "destino-accion destino-accion--espera" : "destino-accion"}>{accion}</span>}
    </>
  );

  if (reel.estado === "listo" && reel.url) {
    return (
      <a className={clase} href={reel.url} download aria-label="Descargar el Reel (MP4)" aria-describedby="destino-reel">
        {contenido("⬇ Descargar")}
      </a>
    );
  }
  const armando = reel.estado === "guion" || reel.estado === "render";
  if (sinReel(reel)) {
    // Con error la fila no queda sin salida: «↻ Reintentar» si quedan intentos; si no, el detalle dice dónde armarlo.
    return (
      <div className={`${clase} destino--error`} role="status">
        {contenido("")}
        {puedeReintentar(reel) && (
          <button type="button" className="destino-accion destino-accion--boton" onClick={() => void reintentar()} disabled={reintentando} aria-describedby="destino-reel">
            {textoReintento(reel, reintentando)}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className={clase} role="status" aria-busy={armando}>
      {contenido(armando ? "Preparando…" : "", true)}
    </div>
  );
}
