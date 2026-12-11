/**
 * PanelVideo.tsx — RM1-b · «Video para Reels»: el carrusel aprobado, contado como video corto.
 *
 * Aparece con las mismas reglas que la descarga (run aprobado). Es liviano: la galería con Remotion se carga
 * aparte (React.lazy) recién cuando el panel se muestra, así la app no paga ese peso al abrir.
 * Los textos del video salen del lienzo (guionDesdeEstado): ya los verificó el revisor.
 */
import { lazy, Suspense } from "react";
import type { Estado } from "../timeline/types.ts";
import { esExportable } from "../lienzo/PanelDescarga.tsx";

const GaleriaVideo = lazy(() => import("./GaleriaVideo.tsx"));

export function PanelVideo({ estado }: { estado: Estado }) {
  if (!esExportable(estado.final?.estado_final)) return null;
  return (
    <section className="panel-video" aria-labelledby="titulo-video">
      <h2 id="titulo-video">Video para Reels</h2>
      <p className="panel-video-ayuda">Elegí un estilo: el video usa los mismos textos verificados del carrusel.</p>
      <Suspense fallback={<p className="panel-video-ayuda">Preparando la vista previa…</p>}>
        <GaleriaVideo estado={estado} />
      </Suspense>
    </section>
  );
}
