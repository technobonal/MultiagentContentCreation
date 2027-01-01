/**
 * MusicaDelReel.tsx — RV5 · Con el Reel ya armado, la música se cambia al lado del video (pedido de Frank, 2027-01-01).
 * Hermana de «Letras del Reel»: cerrada dice qué suena; abierta, el tipo de música y sus pistas. Al tocar una, el Reel
 * arranca de nuevo con ella y queda guardada con la pieza.
 */
import type { Pista } from "@video/sonido/biblioteca";
import { nombreAnimo } from "./musica.ts";
import SelectorMusica from "./SelectorMusica.tsx";

export default function MusicaDelReel({ pista, sugerida, elegir, alEscuchar }: {
  pista: Pista | null; sugerida: string; elegir: (id: string | null) => void; alEscuchar: () => void;
}) {
  return (
    <details className="mas-opciones">
      <summary>
        <span className="mas-opciones-titulo">Música del Reel</span>
        <span className="mas-opciones-resumen">{pista ? `${pista.titulo} · ${nombreAnimo(pista.animo)}` : "Sin música"}</span>
      </summary>
      <div className="submenu-plantilla" role="group" aria-label="Música del Reel">
        <p className="submenu-ayuda">Elige el tipo y toca una canción: el Reel arranca de nuevo con ella. Con ▶ la escuchas sin cambiarla.</p>
        <SelectorMusica pista={pista} sugerida={sugerida} elegir={elegir} alEscuchar={alEscuchar} siempreAbierto />
      </div>
    </details>
  );
}
