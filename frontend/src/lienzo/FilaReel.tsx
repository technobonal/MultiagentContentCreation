/**
 * FilaReel.tsx — PO1-c5 (c5-3) · El Reel pedido en el formulario, como una fila más de «Descargar para publicar».
 *
 * El backend lo hace solo al aprobar (c5-2); esta fila pregunta cómo va (`GET /api/runs/{id}/video/auto`) cada
 * 2 s mientras se arma y muestra el paso en palabras: «El Director arma el guion» → «Renderizando 45 %» → ⬇ MP4.
 * Design thinking: la persona no tiene que ir a la pestaña Video ni esperar mirando; la fila avisa sola cuando está.
 * Con «Reel» solo (principal), la fila va primero: es lo que vino a buscar.
 * Si falla o no se puede (modo relleno), la fila lo dice y manda a la pestaña Video, que sigue funcionando a mano.
 */
import { useEffect, useState } from "react";

export interface EstadoReel {
  readonly estado: "ninguno" | "guion" | "render" | "listo" | "error";
  readonly principal?: boolean;
  readonly pct?: number;
  readonly url?: string | null;
  readonly motivos?: readonly string[];
}

type Llamar = (url: string) => Promise<Response>;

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
      return "El Director creativo arma el guion…";
    case "render":
      return `Renderizando el video · ${Math.max(0, Math.min(100, e.pct ?? 0))} %`;
    case "listo":
      return "MP4 · 9:16\nInstagram, TikTok, Shorts";
    default:
      return `${e.motivos?.[0] ?? "No se pudo hacer el Reel."}\nPodés armarlo en la pestaña Video.`;
  }
}

/** Cómo va el Reel automático de este run (pregunta cada 2 s mientras se arma). `null` = todavía no se sabe. */
export function useReelAuto(runId: string, llamar: Llamar = fetch): EstadoReel | null {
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
  }, [runId, llamar]);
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
  const reel = useReelAuto(runId, llamar);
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
          {reel.estado === "ninguno" ? detalleReel({ ...reel, estado: "error" }) : detalleReel(reel)}
        </span>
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
  return (
    <div className={clase} role="status" aria-busy={armando}>
      {contenido(armando ? "Preparando…" : "", true)}
    </div>
  );
}
