/**
 * PanelVideo.tsx — LZ1 · Piezas livianas del video en el escenario único (patrón de Canva, Figma o CapCut).
 *
 * - `SelectorPieza`: «Carrusel · Video» arriba del lienzo. Cambia lo que muestra el escenario; no pierde nada.
 * - `EscenarioVideo`: el centro en modo Video (reproductor, tira de estilos y acciones), cargado aparte con
 *   React.lazy para que la app no pague el peso de Remotion hasta que la persona elige «Video».
 * - `EquipoVideo`: la columna «Equipo» en modo Video: UN agente, el Director creativo, con sus 6 especialidades.
 * Aparece con las mismas reglas que la descarga (run aprobado); los textos ya los verificó el revisor.
 */
import { lazy, Suspense, type KeyboardEvent } from "react";
import { esExportable } from "../lienzo/PanelDescarga.tsx";
import type { Estado } from "../timeline/types.ts";
import { TarjetaDirector } from "./TarjetaDirector.tsx";
import type { EstudioVideo } from "./useEstudioVideo.ts";

const GaleriaVideo = lazy(() => import("./GaleriaVideo.tsx"));

export type Pieza = "carrusel" | "video";
const PIEZAS: readonly { id: Pieza; nombre: string }[] = [
  { id: "carrusel", nombre: "Carrusel" },
  { id: "video", nombre: "Video para Reels" },
];

/** ¿Ya se puede hacer el video? Solo con el carrusel aprobado (las mismas reglas que la descarga). */
export function videoDisponible(estado: Estado): boolean {
  return esExportable(estado.final?.estado_final);
}

/** La primera pestaña dice qué pieza es: «Póster» (pedido de Frank: volver al póster desde el video) o, con «Reel»
 * solo, «Guion del Reel» (PO1-c5). */
export function SelectorPieza({
  pieza, alElegir, poster = false, reel = false,
}: { pieza: Pieza; alElegir: (p: Pieza) => void; poster?: boolean; reel?: boolean }) {
  // Pestañas: las flechas cambian de pieza (patrón WAI-ARIA tabs con activación automática).
  function alTeclear(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const siguiente = PIEZAS[(PIEZAS.findIndex((p) => p.id === pieza) + 1) % PIEZAS.length]!;
    alElegir(siguiente.id);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-pieza="${siguiente.id}"]`)?.focus();
  }
  return (
    <div className="selector-pieza" role="tablist" aria-label="Pieza" onKeyDown={alTeclear}>
      {PIEZAS.map((p) => (
        <button
          key={p.id}
          type="button"
          role="tab"
          data-pieza={p.id}
          aria-selected={p.id === pieza}
          tabIndex={p.id === pieza ? 0 : -1}
          className="selector-pieza-opcion"
          onClick={() => alElegir(p.id)}
        >
          {p.id !== "carrusel" ? p.nombre : poster ? "Póster" : reel ? "Guion del Reel" : p.nombre}
        </button>
      ))}
    </div>
  );
}

export function EscenarioVideo({ video }: { video: EstudioVideo }) {
  return (
    <Suspense fallback={<p className="panel-video-ayuda">Preparando el video…</p>}>
      <GaleriaVideo video={video} />
    </Suspense>
  );
}

export function EquipoVideo({ video }: { video: EstudioVideo }) {
  return (
    <>
      <TarjetaDirector estado={video.director} />
      {video.director.fase === "inactivo" && (
        <p className="revision-pista">
          Tocá <strong>«Que el Director lo arme»</strong>: planifica el video con estas seis especialidades en una sola
          pasada y usa solo los textos ya verificados.
        </p>
      )}
    </>
  );
}
