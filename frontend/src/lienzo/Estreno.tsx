/**
 * Estreno.tsx — E2 · El momento de aprobar: la pieza se presenta en grande, slide por slide, como en un teléfono.
 *
 * Aparece solo cuando la persona aprueba (no al reabrir una pieza vieja) y nunca hace esperar: descargar y cerrar
 * están a la vista desde el primer segundo. Es un <dialog> nativo: Escape cierra, el foco queda adentro y el fondo,
 * inerte. Los slides pasan solos hasta que la persona toca, desliza o usa el teclado; con «reducir movimiento» no se
 * mueven solos ni hay confeti.
 */
import { useEffect, useRef, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { esperarFuentes } from "./cargarPlantilla.ts";
import { esPoster } from "./fase.ts";
import { POSES_KIRA } from "./mascota/poses.ts";
import { MiniaturaSlide } from "./MiniaturaSlide.tsx";
import { DESTINOS, DESTINOS_POSTER, descargar, nombreArchivo } from "./PanelDescarga.tsx";

const PASO_MS = 2200;
const CONFETI = 22;
const NOMBRES: Readonly<Record<string, string>> = { instagram: "para Instagram", linkedin: "para LinkedIn", redes: "para redes", pdf: "en PDF" };

/** Con el visto bueno del revisor. Aprobar «sin arreglar» cierra la pieza, pero no es para festejar. */
export const mereceEstreno = (estado: Estado): boolean =>
  (estado.final?.estado_final === "aprobada" || estado.final?.estado_final === "aprobada_con_advertencias") &&
  estado.run?.reel !== "principal"; // el Reel solo tiene su propio estreno

const sinMovimiento = () => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

export function Estreno({ svg, estado, runId, onCerrar }: { svg: string; estado: Estado; runId: string; onCerrar: () => void }) {
  const dialogo = useRef<HTMLDialogElement>(null);
  const pista = useRef<HTMLDivElement>(null);
  const [fuentesListas, setFuentesListas] = useState(false);
  const [actual, setActual] = useState(1);
  const [solo, setSolo] = useState(() => !sinMovimiento()); // los slides pasan solos
  const [bajando, setBajando] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const poster = esPoster(estado);
  const total = poster ? 1 : (estado.run?.num_slides ?? 1);
  const destinos = (poster ? DESTINOS_POSTER : DESTINOS).slice(0, 2);
  const sello = estado.final?.sello;

  useEffect(() => {
    dialogo.current?.showModal?.();
    let vigente = true;
    void esperarFuentes().then(() => vigente && setFuentesListas(true));
    return () => {
      vigente = false;
    };
  }, []);

  const ir = (slide: number) => {
    const el = pista.current;
    el?.scrollTo?.({ left: (slide - 1) * el.clientWidth, behavior: sinMovimiento() ? "auto" : "smooth" });
    setActual(slide);
  };
  useEffect(() => {
    if (!solo || !fuentesListas || actual >= total) return;
    const t = setTimeout(() => ir(actual + 1), PASO_MS);
    return () => clearTimeout(t);
  }, [solo, fuentesListas, actual, total]);

  async function bajar(destino: (typeof destinos)[number]) {
    setSolo(false);
    setError(null);
    setBajando(destino.id);
    const motivo = await descargar(runId, destino.formato, nombreArchivo(runId, destino, poster));
    setBajando(null);
    if (motivo) setError(motivo);
    else setListo(destino.id);
  }

  return (
    <dialog
      ref={dialogo}
      className="estreno-pieza"
      aria-labelledby="titulo-estreno"
      onClose={onCerrar}
      onClick={(e) => e.target === e.currentTarget && dialogo.current?.close()}
    >
      <div className="confeti" aria-hidden="true">
        {Array.from({ length: CONFETI }, (_, i) => <i key={i} style={{ "--i": i } as React.CSSProperties} />)}
      </div>
      <div className="estreno-hoja">
        <button type="button" className="boton-icono estreno-cerrar" aria-label="Cerrar" onClick={() => dialogo.current?.close()}>✕</button>

        <div className="estreno-telefono">
          <div
            ref={pista}
            className="estreno-pista"
            onPointerDown={() => setSolo(false)}
            onWheel={() => setSolo(false)}
            onScroll={(e) => {
              const { scrollLeft, clientWidth } = e.currentTarget;
              // Mientras pasan solos manda el reloj: el desplazamiento suave todavía va por el slide anterior.
              if (!solo && clientWidth > 0) setActual(Math.round(scrollLeft / clientWidth) + 1);
            }}
          >
            {Array.from({ length: total }, (_, i) => (
              <MiniaturaSlide
                key={i}
                svg={svg}
                estado={estado}
                slide={i + 1}
                activa={false}
                deshabilitada={false}
                etiqueta={poster ? "Tu póster" : `Slide ${i + 1} de ${total}: pasar al siguiente`}
                fuentesListas={fuentesListas}
                onSeleccionar={() => {
                  setSolo(false);
                  if (total > 1) ir(((i + 1) % total) + 1);
                }}
              />
            ))}
          </div>
          {total > 1 && (
            <div className="estreno-puntos" role="group" aria-label="Slides">
              {Array.from({ length: total }, (_, i) => (
                <button key={i} type="button" aria-label={`Ver el slide ${i + 1}`} aria-current={actual === i + 1 ? "true" : undefined}
                  onClick={() => {
                    setSolo(false);
                    ir(i + 1);
                  }} />
              ))}
            </div>
          )}
        </div>

        <div className="estreno-texto">
          <img className="estreno-kira" src={POSES_KIRA.sello.href} alt="" />
          <h2 id="titulo-estreno">¡Tu {poster ? "póster" : "carrusel"} está listo!</h2>
          {sello && sello.afirmaciones_totales > 0 && (
            <p className="estreno-sello">
              <strong>{sello.afirmaciones_respaldadas} de {sello.afirmaciones_totales}</strong> datos respaldados por tu documento
            </p>
          )}
          <div className="estreno-acciones">
            {destinos.map((d, i) => (
              <button key={d.id} type="button" className={i === 0 ? "boton boton-primario" : "boton"} autoFocus={i === 0}
                disabled={bajando !== null} aria-busy={bajando === d.id} onClick={() => void bajar(d)}>
                {bajando === d.id ? "Preparando…" : listo === d.id ? `✓ ${d.nombre}: descargado` : `⬇ Descargar ${NOMBRES[d.id] ?? d.nombre}`}
              </button>
            ))}
            <button type="button" className="boton boton--sutil" onClick={() => dialogo.current?.close()}>
              {poster ? "Cambiar textos o ver más formatos" : "Cambiar letras, colores o textos"}
            </button>
          </div>
          {estado.run?.reel === "extra" && <p className="estreno-nota">Tu Reel se está haciendo: lo encuentras en las descargas al cerrar.</p>}
          {error && <p role="alert" className="panel-aprobacion-errores">{error}</p>}
        </div>
      </div>
    </dialog>
  );
}
