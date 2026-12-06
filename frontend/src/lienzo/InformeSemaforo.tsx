/**
 * InformeSemaforo.tsx — El semáforo por slide que calcula el servidor (GET /api/runs/{id}/informe).
 * Solo lo muestra: quien decide si se puede aprobar es el servidor.
 */
import type { Informe } from "./aprobacion.ts";

export function InformeSemaforo({ informe }: { informe: Informe }) {
  const rojos = informe.slides.filter((s) => s.color === "rojo").map((s) => s.slide);
  const avisos = informe.slides.filter((s) => s.avisos.length > 0).map((s) => s.slide);
  return (
    <section className="semaforo" aria-label="Informe de revisión">
      <p className={`semaforo-resumen semaforo-${informe.visto_bueno ? "verde" : "rojo"}`}>
        {informe.visto_bueno ? "Con visto bueno: pasó los controles" : "Sin visto bueno"}
      </p>
      {informe.generales.map((m) => (
        <p key={m} className="semaforo-motivo">
          {m}
        </p>
      ))}
      {/* Sin lista slide por slide: el color de cada uno ya está en la barra de abajo (1–6) y el porqué, en la
          revisión del slide. Acá solo el resumen y cómo llegar al detalle. */}
      {rojos.length > 0 && (
        <p className="semaforo-motivo">
          {rojos.length === 1 ? "Slide en rojo" : "Slides en rojo"}: {rojos.join(", ")}. Tocá su número en la barra de
          abajo para ver el porqué y corregirlo.
        </p>
      )}
      {avisos.length > 0 && (
        <p className="semaforo-motivo semaforo-aviso">
          Avisos (no bloquean) en {avisos.length === 1 ? "el slide" : "los slides"} {avisos.join(", ")}.
        </p>
      )}
      <p className="panel-aprobacion-aviso">Verde significa que pasó los controles, no que sea verdad: el revisor puede equivocarse.</p>
    </section>
  );
}
