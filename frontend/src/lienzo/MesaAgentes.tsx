/**
 * MesaAgentes.tsx — Franja con los agentes del sistema: quién acaba de actuar (resaltado
 * y pulsando) y cuál fue la última acción de cada uno. Cada ficha lleva su mini-avatar.
 * Se lee del estado del reductor. Al terminar el run, cada ficha pasa a su estado final
 * ("Terminado" / "Sin intervención") en vez de quedarse con su última acción.
 */
import { Avatar } from "./avatares.tsx";
import {
  AGENTES_MESA, especialidadDeAgente, nombreAgente, nombreEspecialidad, textoEstadoAgente, textoFaseDeTipo, ultimoEvento,
} from "./fase.ts";
import type { IdiomaFase } from "./fase.ts";
import type { Estado } from "../timeline/types.ts";

export function MesaAgentes({
  estado, idioma, relevo = null,
}: {
  estado: Estado;
  idioma: IdiomaFase;
  // Agente que trabaja durante un silencio largo sin haber emitido aún (p. ej. el revisor esperando cupo).
  relevo?: string | null;
}) {
  // Agente que hizo el último evento aplicado (null si aún no hay ninguno), salvo que otro tome el relevo.
  const activo = relevo ?? ultimoEvento(estado)?.agente ?? null;

  return (
    <div className="mesa" aria-label="Agentes">
      {/* Una ficha por agente, en orden de intervención. */}
      {AGENTES_MESA.map((agente) => {
        const entrada = estado.agentes[agente];
        const especialidad = especialidadDeAgente(estado, agente);
        const clase =
          agente === activo ? "agente agente-activo" : entrada ? "agente agente-hecho" : "agente";
        return (
          <div key={agente} className={clase}>
            <Avatar agente={agente} tamano={22} />
            <div className="agente-texto">
              <span className="agente-nombre">{nombreAgente(agente, idioma)}</span>
              {/* El oficio que está ejerciendo (solo el director de arte los tiene). */}
              {especialidad !== null && (
                <span key={especialidad} className="agente-especialidad">
                  {nombreEspecialidad(especialidad, idioma)}
                </span>
              )}
              {/* Su última acción mientras el run avanza; su estado final cuando terminó. */}
              <span className="agente-estado">
                {agente === relevo ? textoFaseDeTipo("verificacion_fidelidad", idioma) : textoEstadoAgente(estado, agente, idioma)}
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}