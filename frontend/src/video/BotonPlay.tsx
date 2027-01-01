/**
 * BotonPlay.tsx — El ▶ grande sobre un Reel que todavía no se reprodujo (pedido de Frank, 2027-01-01: «que la persona
 * misma presione play»). Cubre todo el video: se puede tocar en cualquier parte. Ningún Reel arranca solo.
 */
import type { MouseEvent } from "react";

export function BotonPlay({ alTocar }: { alTocar: (e: MouseEvent) => void }) {
  return (
    <button type="button" className="boton-reproducir" aria-label="Reproducir el Reel" onClick={alTocar}>
      <span aria-hidden="true">
        <svg viewBox="0 0 24 24" width="44%" height="44%" fill="currentColor"><path d="M8 5.2v13.6a.9.9 0 0 0 1.4.75l10-6.8a.9.9 0 0 0 0-1.5l-10-6.8A.9.9 0 0 0 8 5.2z" /></svg>
      </span>
    </button>
  );
}
