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
              {/* PO1-c: las seis especialidades del Director creativo (progreso, la que piensa y sus notas). */}
              {agente === "director_creativo" && entrada !== undefined && (
                <RolesDirector estado={estado} idioma={idioma} pensando={activo === agente} />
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

/**
 * UX (pedido de Frank, 2026-12-15): antes eran seis pastillas iguales y apagadas, con las notas escondidas en un
 * `title` (inalcanzables en celular). Ahora:
 *   · mientras trabaja: barra «n de 6» y una lista vertical (✓ hecha · punto que late = la que piensa · vacía),
 *     con la nota de la que piensa debajo, en vivo;
 *   · al terminar: una línea «✓ 6 especialidades» que se despliega para leer qué decidió en cada una.
 */
function RolesDirector({ estado, idioma, pensando }: { estado: Estado; idioma: IdiomaFase; pensando: boolean }) {
  const notas = estado.notasDirector ?? {};
  const terminado = ejecucionTerminada(estado);
  const actual = !terminado && pensando && ultimoEvento(estado)?.tipo === "nota_director" ? rolEnCurso(estado) : null;
  // La que está pensando todavía no cuenta como hecha (su nota se ve en vivo debajo).
  const hechos = ROLES_POSTER.filter((rol) => notas[rol] !== undefined && rol !== actual).length;
  const es = idioma === "es";

  if (terminado) {
    return (
      <details className="roles-notas">
        {/* Corto a propósito: la columna es angosta y una sola línea se lee de un vistazo. */}
        <summary aria-label={es ? `Ver las ${hechos} notas del Director` : `Ver as ${hechos} notas do Diretor`}>
          <span className="roles-check" aria-hidden="true">✓</span>
          <span className="roles-ver">{es ? `Ver sus ${hechos} notas` : `Ver as ${hechos} notas`}</span>
        </summary>
        <ol className="roles-lista">
          {ROLES_POSTER.filter((rol) => notas[rol] !== undefined).map((rol) => (
            <li key={rol} className="rol-paso rol-paso--hecho">
              <span className="rol-nombre">{nombreRolPoster(rol, idioma)}</span>
              <span className="rol-nota">{notas[rol]}</span>
            </li>
          ))}
        </ol>
      </details>
    );
  }

  return (
    <div className="roles-director">
      <div className="roles-progreso" role="progressbar" aria-valuemin={0} aria-valuemax={ROLES_POSTER.length}
        aria-valuenow={hechos} aria-label={es ? "Especialidades pensadas" : "Especialidades pensadas"}>
        <span style={{ width: `${(hechos / ROLES_POSTER.length) * 100}%` }} />
      </div>
      <span className="roles-cuenta">{hechos} {es ? "de" : "de"} {ROLES_POSTER.length}</span>
      <ol className="roles-lista">
        {ROLES_POSTER.map((rol) => {
          const estadoRol = rol === actual ? "actual" : notas[rol] !== undefined ? "hecho" : "pendiente";
          return (
            <li key={rol} className={`rol-paso rol-paso--${estadoRol}`} aria-current={estadoRol === "actual" ? "step" : undefined}>
              <span className="rol-marca" aria-hidden="true">{estadoRol === "hecho" ? "✓" : ""}</span>
              <span className="rol-nombre">{nombreRolPoster(rol, idioma)}</span>
              {estadoRol === "actual" && notas[rol] && <span className="rol-nota rol-nota--viva">{notas[rol]}</span>}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
