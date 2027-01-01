/**
 * EscenarioReel.tsx — PO1-c5 · Con «Reel» solo, al aprobar la pantalla va directo al Reel (pedido de Frank:
 * «si yo pido Reel me debe llevar directo al Reel»).
 *
 * Muestra el Reel que el servidor hace solo (c5-2): mientras se arma, el paso en palabras y su progreso en un marco
 * 9:16; cuando está, el MP4 con su ▶ y «Descargar Reel». Si el Reel automático no existe, se muestra el estudio directamente.
 * Pantalla de descarga (2026-12-15): si falló, el marco lo dice con su motivo y ofrece «↻ Reintentar» (acción
 * principal, hasta 3 veces) y «✎ Armarlo con el Director» (antes la persona caía al estudio sin saber por qué).
 * RV2: «▶ Ver cómo se armó» repite la construcción (escena por escena, con sus sellos) desde los eventos guardados.
 */
import { useRef, useState, type ReactNode } from "react";
import { AvisosReel } from "./AvisosReel.tsx";
import { BotonPlay } from "./BotonPlay.tsx";
import { textoVence } from "./vencimiento.ts";
import { detalleReel, IconoReel, puedeReintentar, sinReel, textoReintento, useReelAuto, useReintentoReel } from "../lienzo/FilaReel.tsx";

/** ¿Se muestra el escenario del Reel automático (y no el estudio)? Sin Reel automático, va el estudio. */
export function hayReelAuto(reel: ReturnType<typeof useReelAuto>): boolean {
  return reel !== null && reel.estado !== "ninguno";
}

export function EscenarioReel({
  runId, estudio, editar, setEditar, repeticion,
}: { runId: string; estudio: ReactNode; editar: boolean; setEditar: (v: boolean) => void; repeticion?: ReactNode }) {
  const [verArmado, setVerArmado] = useState(false);
  const { intento, reintentar, reintentando, aviso } = useReintentoReel(runId);
  const reel = useReelAuto(runId, fetch, intento);
  if (editar || !reel || !hayReelAuto(reel)) {
    return (
      <>
        {editar && (
          <button type="button" className="boton boton--secundaria boton--chico escenario-reel-volver" onClick={() => setEditar(false)}>
            ← Volver a mi Reel
          </button>
        )}
        {estudio}
      </>
    );
  }
  const listo = reel.estado === "listo" && reel.url;
  const fallo = sinReel(reel);
  if (verArmado && repeticion) {
    return (
      <>
        <button type="button" className="boton boton--secundaria boton--chico escenario-reel-volver" onClick={() => setVerArmado(false)}>
          ← Volver a mi Reel
        </button>
        {repeticion}
      </>
    );
  }
  return (
    <section className="escenario-reel" aria-label="Tu Reel">
      <div className="escenario-reel-marco">
        {fallo ? (
          <div className="escenario-reel-armando escenario-reel-error" role="alert">
            <span className="escenario-reel-icono">
              <IconoReel />
            </span>
            <p className="escenario-reel-titulo">{reel.estado === "vencido" ? "Tu Reel ya no está guardado" : "No se pudo hacer tu Reel"}</p>
            <p className="escenario-reel-nota">{detalleReel(reel)}</p>
            {!puedeReintentar(reel) && <p className="escenario-reel-nota">Ya se reintentó varias veces: ármalo con el Director.</p>}
          </div>
        ) : listo ? (
          <VideoDelReel key={reel.url} src={reel.url!} />
        ) : (
          <div className="escenario-reel-armando" role="status" aria-busy="true">
            <span className="escenario-reel-icono">
              <IconoReel />
            </span>
            <p>{detalleReel(reel)}</p>
            <span className="destino-progreso escenario-reel-progreso" aria-hidden="true">
              <span style={{ width: `${reel.estado === "render" ? (reel.pct ?? 0) : 4}%` }} />
            </span>
            <p className="escenario-reel-nota">Se hace solo: puedes quedarte aquí o seguir con otra cosa.</p>
          </div>
        )}
      </div>
      {listo && <AvisosReel avisos={reel.avisos} comoArreglarlo="Míralo entero antes de publicarlo." />}
      {listo && reel.vence && <p className="escenario-reel-nota escenario-reel-vence">{textoVence(reel.vence)}</p>}
      <div className="escenario-reel-acciones">
        {fallo && puedeReintentar(reel) && (
          <button type="button" className="boton boton--decision boton--grande" onClick={() => void reintentar()} disabled={reintentando}>
            {textoReintento(reel, reintentando)}
          </button>
        )}
        {listo && (
          <a className="boton boton--decision boton--grande" href={reel.url ?? undefined} download>
            ⬇ Descargar Reel
          </a>
        )}
        {listo && repeticion && (
          <button type="button" className="boton boton--secundaria" onClick={() => setVerArmado(true)}>
            ▶ Ver cómo se armó
          </button>
        )}
        {/* Solo si falló: es la salida cuando ya no quedan reintentos (con el Reel hecho, Frank pidió quitar «Editarlo»). */}
        {fallo && (
          <button type="button" className="boton boton--secundaria" onClick={() => setEditar(true)}>
            ✎ Armarlo con el Director
          </button>
        )}
      </div>
      {aviso && (
        <p className="revision-pista" role="alert">
          {aviso}
        </p>
      )}
    </section>
  );
}

/** El MP4 terminado, quieto en la portada hasta que la persona toca ▶ (el primer cuadro está vacío: se muestra el segundo y medio). */
function VideoDelReel({ src }: { src: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [empezo, setEmpezo] = useState(false);
  return (
    <>
      <video
        ref={video} className="escenario-reel-video" src={src} controls={empezo} loop playsInline preload="auto"
        onLoadedMetadata={(e) => void (e.currentTarget.currentTime = Math.min(1.5, e.currentTarget.duration / 2))}
        onPlay={() => setEmpezo(true)}
      />
      {!empezo && (
        <BotonPlay
          alTocar={() => {
            if (!video.current) return;
            video.current.currentTime = 0;
            void video.current.play();
          }}
        />
      )}
    </>
  );
}
