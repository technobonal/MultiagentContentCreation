/** Piezas que comparten las secciones de «Mi cuenta»: la tarjeta y el aviso de cada formulario. */
import type { ReactNode } from "react";

/** Aviso de un formulario: éxito (verde) o error (rojo), anunciado al lector de pantalla. */
export type Aviso = { ok: boolean; texto: string } | null;

export function AvisoForm({ aviso }: { aviso: Aviso }) {
  if (!aviso) return null;
  return (
    <p className={aviso.ok ? "mc-aviso mc-aviso-ok" : "mc-aviso mc-aviso-error"} role={aviso.ok ? "status" : "alert"}>
      {aviso.ok ? "✓ " : ""}
      {aviso.texto}
    </p>
  );
}

export function Tarjeta({ titulo, bajada, children, peligro = false }: { titulo: string; bajada?: string; children: ReactNode; peligro?: boolean }) {
  return (
    <section className={peligro ? "mc-tarjeta mc-tarjeta-peligro" : "mc-tarjeta"}>
      <h3>{titulo}</h3>
      {bajada && <p className="mc-bajada">{bajada}</p>}
      {children}
    </section>
  );
}
