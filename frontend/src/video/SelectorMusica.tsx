/**
 * SelectorMusica.tsx — S4 · Elegir la pista del video sin salir del escenario.
 *
 * Plegado (lo normal): una fila con la pista que suena, ▶ para escuchar una muestra y «Cambiar».
 * Abierto: chips de ánimo (Energía, Pop, Calma…) y la lista de pistas de ese ánimo como grupo de radio, cada una con
 * su ▶. «Sin música» siempre a mano. La muestra (10 s desde el primer compás) pausa el reproductor para no mezclarse.
 * Al elegir, el video se reacomoda solo al compás de la nueva pista (video/src/sonido/sincronia.ts).
 */
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import type { Pista } from "@video/sonido/biblioteca";
import { animosDisponibles, describirPista, pistasDe } from "./musica.ts";

const SEGUNDOS_MUESTRA = 10;

/** Un solo reproductor de muestras para toda la tira: tocar otra pista corta la anterior. */
function useMuestra(alEmpezar: () => void) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const corte = useRef<number | undefined>(undefined);
  const [sonando, setSonando] = useState<string | null>(null);
  const parar = () => {
    audio.current?.pause();
    window.clearTimeout(corte.current);
    setSonando(null);
  };
  useEffect(() => parar, []);
  const alternar = (p: Pista) => {
    if (sonando === p.id) return parar();
    parar();
    const a = (audio.current ??= new Audio());
    a.src = `/${p.archivo}`;
    a.currentTime = p.compases[0] ?? 0;
    a.volume = 0.8;
    alEmpezar();
    void a.play().then(
      () => {
        setSonando(p.id);
        corte.current = window.setTimeout(parar, SEGUNDOS_MUESTRA * 1000);
      },
      () => setSonando(null),
    );
  };
  return { sonando, alternar, parar };
}

export interface PropsSelectorMusica {
  readonly pista: Pista | null;
  readonly sugerida: string;
  readonly elegir: (id: string | null) => void;
  /** Se llama antes de una muestra (pausa el reproductor del video). */
  readonly alEscuchar: () => void;
  /** Dentro de una tarjeta que ya se pliega (RV5): sin la fila «Cambiar música». */
  readonly siempreAbierto?: boolean;
}

export default function SelectorMusica({ pista, sugerida, elegir, alEscuchar, siempreAbierto = false }: PropsSelectorMusica) {
  const [abierto, setAbierto] = useState(siempreAbierto);
  const [animo, setAnimo] = useState(pista?.animo ?? "energia");
  const { sonando, alternar, parar } = useMuestra(alEscuchar);
  const idPanel = useId();
  const pistas = pistasDe(animo);
  // Opciones del grupo de radio: «Sin música» y las pistas del ánimo visible.
  const opciones: (string | null)[] = [null, ...pistas.map((p) => p.id)];
  const elegida = pista?.id ?? null;

  function alTeclear(e: KeyboardEvent<HTMLUListElement>) {
    const paso = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (paso === 0) return;
    e.preventDefault();
    const i = Math.max(0, opciones.indexOf(elegida));
    const siguiente = opciones[(i + paso + opciones.length) % opciones.length] ?? null;
    elegir(siguiente);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-pista="${siguiente ?? "ninguna"}"]`)?.focus();
  }

  const alElegir = (id: string | null) => {
    parar(); // la muestra no se mezcla con el video, que queda con la nueva
    elegir(id);
  };

  const fila = (id: string | null, contenido: React.ReactNode, p?: Pista) => {
    const marcada = id === elegida;
    return (
      <li key={id ?? "ninguna"} className={marcada ? "pista-musica elegida" : "pista-musica"}>
        <button
          type="button"
          role="radio"
          aria-checked={marcada}
          // Entra en el orden de Tab la elegida; si está en otro ánimo, «Sin música».
          tabIndex={marcada || (!opciones.includes(elegida) && id === null) ? 0 : -1}
          data-pista={id ?? "ninguna"}
          className="pista-musica-elegir"
          onClick={() => alElegir(id)}
        >
          <span className="pista-musica-textos">{contenido}</span>
          {/* El lector de pantalla ya lo dice con aria-checked. */}
          {marcada && <span className="pista-musica-puesta" aria-hidden="true">✓ Elegida</span>}
        </button>
        {p && (
          <button
            type="button"
            className="pista-musica-oir"
            aria-label={sonando === p.id ? `Parar la muestra de ${p.titulo}` : `Escuchar ${p.titulo}`}
            aria-pressed={sonando === p.id}
            onClick={() => alternar(p)}
          >
            <span aria-hidden="true">{sonando === p.id ? "■" : "▶"}</span>
          </button>
        )}
      </li>
    );
  };

  return (
    <section className="selector-musica" aria-label="Música del video">
      {!siempreAbierto && <div className="selector-musica-resumen">
        <span className="selector-musica-titulo" aria-hidden="true">
          ♪
        </span>
        <span className="selector-musica-actual">
          {pista ? (
            <>
              {pista.id === sugerida && <span title="Sugerida para este estilo">★ </span>}
              {describirPista(pista)}
            </>
          ) : (
            "Sin música"
          )}
        </span>
        {pista && (
          <button
            type="button"
            className="boton boton--secundaria pista-musica-oir"
            aria-label={sonando === pista.id ? "Parar la muestra" : `Escuchar ${pista.titulo}`}
            aria-pressed={sonando === pista.id}
            onClick={() => alternar(pista)}
          >
            <span aria-hidden="true">{sonando === pista.id ? "■" : "▶"}</span>
          </button>
        )}
        <button
          type="button"
          className="boton boton--secundaria"
          aria-expanded={abierto}
          aria-controls={idPanel}
          onClick={() => {
            if (abierto) parar();
            setAbierto(!abierto);
          }}
        >
          {abierto ? "Listo" : "Cambiar música"}
        </button>
      </div>}

      {abierto && (
        <div id={idPanel} className="selector-musica-panel">
          <div className="animos-musica" role="group" aria-label="Ánimo">
            {animosDisponibles().map((a) => (
              <button
                key={a.id}
                type="button"
                className={a.id === animo ? "chip-animo elegido" : "chip-animo"}
                aria-pressed={a.id === animo}
                onClick={() => setAnimo(a.id)}
              >
                {a.nombre}
              </button>
            ))}
          </div>
          <ul className={siempreAbierto ? "lista-musica entera" : "lista-musica"} role="radiogroup" aria-label="Pista" onKeyDown={alTeclear}>
            {fila(null, <span className="pista-musica-nombre">Sin música</span>)}
            {pistas.map((p) =>
              fila(
                p.id,
                <>
                  <span className="pista-musica-nombre">
                    {p.id === sugerida && <span title="Sugerida para este estilo">★ </span>}
                    {p.titulo}
                  </span>
                  <span className="pista-musica-detalle">
                    {describirPista(p).split(" · ").slice(2).join(" · ")}
                    {p.credito ? " · crédito en el cierre" : ""}
                  </span>
                </>,
                p,
              ),
            )}
          </ul>
          <p className={siempreAbierto ? "submenu-ayuda" : "panel-video-ayuda"}>El video se acomoda solo al compás de la pista que elijas.</p>
        </div>
      )}
    </section>
  );
}
