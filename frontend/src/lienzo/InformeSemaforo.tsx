/**
 * InformeSemaforo.tsx — El semáforo por slide que calcula el servidor (GET /api/runs/{id}/informe).
 * Solo lo muestra: quien decide si se puede aprobar es el servidor.
 */
import { UNIDAD_SLIDE, type Unidad } from "./fase.ts";
import type { Informe } from "./aprobacion.ts";

const AYUDA =
  "Verde significa que pasó los controles, no que sea verdad: el revisor puede equivocarse. " +
  "Para cambiar un texto, tocá su miniatura y usá «Verificar mi cambio»: se vuelve a verificar contra la fuente.";

export function InformeSemaforo({ informe, unidad = UNIDAD_SLIDE }: { informe: Informe; unidad?: Unidad }) {
  const rojos = informe.slides.filter((s) => s.color === "rojo").map((s) => s.slide);
  const avisos = informe.slides.filter((s) => s.avisos.length > 0).map((s) => s.slide);
  return (
    <section className="semaforo" aria-label="Informe de revisión">
      <p className={`semaforo-resumen semaforo-${informe.visto_bueno ? "verde" : "rojo"}`}>
        <span>{informe.visto_bueno ? "✓ Con visto bueno" : "✕ Sin visto bueno"}</span>
        {/* Lo que antes eran dos párrafos fijos ahora vive en un ⓘ: a mano, sin ocupar la tarjeta. */}
        <span className="semaforo-info" tabIndex={0} role="note" aria-label={AYUDA} title={AYUDA}>
          i
        </span>
      </p>
      {informe.nada_que_verificar && (
        <p className="semaforo-motivo">
          Nada que corregir: el póster no tiene fechas, lugares, ofertas ni cifras que verificar contra la fuente.
        </p>
      )}
      {informe.generales.map((m) => (
        <p key={m} className="semaforo-motivo">
          {m}
        </p>
      ))}
      {/* Sin lista slide por slide: el color de cada uno ya está en la barra de abajo (1–6) y el porqué, en la
          revisión del slide. Acá solo el resumen y cómo llegar al detalle. */}
      {rojos.length > 0 && (
        <p className="semaforo-motivo">
          {rojos.length === 1 ? `${unidad.uno} en rojo` : `${unidad.uno}s en rojo`}: {rojos.join(", ")}. Tocá su número en la barra de
          abajo para ver el porqué y corregirlo.
        </p>
      )}
      {avisos.length > 0 && (
        <p className="semaforo-motivo semaforo-aviso">
          Avisos (no bloquean) en {avisos.length === 1 ? unidad.el : unidad.los} {avisos.join(", ")}.
        </p>
      )}
    </section>
  );
}
