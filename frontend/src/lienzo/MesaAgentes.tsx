/**
 * MesaAgentes.tsx — Franja con los agentes del sistema: quién acaba de actuar (resaltado
 * y pulsando) y cuál fue la última acción de cada uno. Cada ficha lleva su mini-avatar.
 * Se lee del estado del reductor. Al terminar el run, cada ficha pasa a su estado final
 * ("Terminado" / "Sin intervención") en vez de quedarse con su última acción.
 */
import { Avatar } from "./avatares.tsx";
import {
  ROLES_POSTER, agentesDeMesa, ejecucionTerminada, especialidadDeAgente, nombreAgente, nombreEspecialidad, nombreRolPoster,
  rolEnCurso, textoEstadoAgente, textoFaseDeTipo, ultimoEvento,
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
      {agentesDeMesa(estado).map((agente) => {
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
              {/* PO1-c: las seis especialidades del Director creativo; la que ejerce, encendida, y las pensadas, hechas. */}
              {agente === "director_creativo" && entrada !== undefined && (
                <span className="roles-director" aria-label={idioma === "es" ? "Especialidades" : "Especialidades"}>
                  {ROLES_POSTER.map((rol) => {
                    const hecho = estado.notasDirector?.[rol] !== undefined;
                    const actual = !ejecucionTerminada(estado) && activo === agente && rolEnCurso(estado) === rol
                      && ultimoEvento(estado)?.tipo === "nota_director";
                    return (
                      <span key={rol} className={`rol-director${actual ? " rol-actual" : hecho ? " rol-hecho" : ""}`}
                        title={estado.notasDirector?.[rol]}>
                        <Avatar agente="director_creativo" herramienta={rol} tamano={14} />
                        {nombreRolPoster(rol, idioma)}
                      </span>
                    );
                  })}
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