/**
 * MusicaDelReel.tsx — RV5 · Con el Reel ya armado, la música se cambia debajo de las miniaturas (pedido de Frank, 2027-01-01).
 * Hermana de «Letras del Reel»: cerrada dice qué suena; abierta, el tipo de música y sus pistas. Al tocar una, el Reel
 * vuelve a la portada con ella puesta y queda guardada con la pieza. Abajo dice cuál quedó, y «Listo» cierra la tarjeta y
 * lleva al Reel para verlo con ella (pedido de Frank: no se notaba que la canción ya estaba elegida).
 */
import { useRef, useState } from "react";
import type { Pista } from "@video/sonido/biblioteca";
import { nombreAnimo } from "./musica.ts";
import SelectorMusica from "./SelectorMusica.tsx";

export default function MusicaDelReel({ pista, sugerida, elegir, alEscuchar }: {
  pista: Pista | null; sugerida: string; elegir: (id: string | null) => void; alEscuchar: () => void;
}) {
  const tarjeta = useRef<HTMLDetailsElement>(null);
  const [vez, setVez] = useState(0); // al cerrar se monta de nuevo: corta la muestra y vuelve al tipo de la elegida
  const listo = () => {
    tarjeta.current!.open = false;
    const quieto = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    tarjeta.current!.closest(".reel-a-pedido")?.scrollIntoView({ block: "start", behavior: quieto ? "auto" : "smooth" });
  };
  return (
    <details ref={tarjeta} className="mas-opciones" onToggle={(e) => { if (!e.currentTarget.open) setVez((n) => n + 1); }}>
      <summary>
        <span className="mas-opciones-titulo">Música del Reel</span>
        <span className="mas-opciones-resumen">{pista ? `${pista.titulo} · ${nombreAnimo(pista.animo)}` : "Sin música"}</span>
      </summary>
      <div className="submenu-plantilla" role="group" aria-label="Música del Reel">
        <p className="submenu-ayuda">Elige el tipo y toca una canción: queda puesta en tu Reel. Con ▶ la escuchas sin cambiarla.</p>
        <SelectorMusica key={vez} pista={pista} sugerida={sugerida} elegir={elegir} alEscuchar={alEscuchar} siempreAbierto />
        <div className="musica-lista">
          <p role="status">
            <span aria-hidden="true">✓</span> {pista ? <>Tu Reel lleva <strong>{pista.titulo}</strong></> : "Tu Reel va sin música"}
          </p>
          <button type="button" className="boton boton--principal" onClick={listo}>Listo, ver mi Reel</button>
        </div>
      </div>
    </details>
  );
}
