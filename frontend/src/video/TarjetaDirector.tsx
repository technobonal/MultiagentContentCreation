/**
 * TarjetaDirector.tsx — RM1-d3 · El Director creativo trabajando en vivo: UN agente con seis chips de especialidad.
 *
 * Cada chip se enciende con una señal real del backend (el modelo terminó de anotar ese rol). Mientras trabaja, el
 * encabezado dice qué especialidad está pensando; al terminar, cada chip muestra su nota. Se reusa en el póster.
 * Accesible: la región anuncia (aria-live polite) solo el encabezado; los chips son una lista con su estado en texto.
 */
import { NOMBRE_ROL, ROLES_DIRECTOR, rolEnCurso, type EstadoDirector } from "./director.ts";

export function TarjetaDirector({ estado }: { estado: EstadoDirector }) {
  const enCurso = rolEnCurso(estado);
  const titulo =
    estado.fase === "trabajando"
      ? enCurso
        ? `Pensando como ${NOMBRE_ROL[enCurso].toLowerCase()}…`
        : "Armando las escenas…"
      : estado.fase === "listo"
        ? "Guion listo: así lo pensó"
        : "6 especialidades, 1 sola pasada";
  return (
    <section className="tarjeta-director" data-fase={estado.fase} aria-label="Director creativo">
      <p className="tarjeta-director-titulo" aria-live="polite">
        <span className="tarjeta-director-nombre">Director creativo</span> · {titulo}
      </p>
      <ul className="chips-director">
        {ROLES_DIRECTOR.map((rol) => {
          const nota = estado.notas[rol];
          const fase = nota !== undefined ? "listo" : rol === enCurso ? "activo" : "espera";
          return (
            <li key={rol} className="chip-director" data-fase={fase}>
              <span className="chip-director-nombre">{NOMBRE_ROL[rol]}</span>
              <span className="solo-lector">{fase === "listo" ? " listo" : fase === "activo" ? " pensando" : " en espera"}</span>
              {nota && <span className="chip-director-nota">{nota}</span>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
