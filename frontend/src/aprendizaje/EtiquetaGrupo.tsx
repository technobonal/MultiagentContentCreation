/** Chip que dice qué parte del sistema mide una tarjeta (modelo, búsqueda u operación); `title` lo explica. */
import { GRUPOS } from "./numeros.ts";
import type { Grupo } from "./numeros.ts";

export function EtiquetaGrupo({ grupo }: { grupo: Grupo }) {
  const g = GRUPOS[grupo];
  return (
    <span className={`grupo grupo-${grupo}`} title={g.ayuda}>
      <span aria-hidden="true">{g.marca}</span> {g.nombre}
    </span>
  );
}

/** La ayuda sin el prefijo técnico («LLM metric: …»), con mayúscula inicial. */
function explicacion(ayuda: string): string {
  const texto = ayuda.split(": ")[1] ?? ayuda;
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Leyenda de los grupos, arriba del tablero: la guía para leer los chips. */
export function LeyendaGrupos() {
  return (
    <ul className="leyenda-grupos" aria-label="Qué mide cada tarjeta">
      {(["llm", "busqueda", "operacion"] as const).map((g) => (
        <li key={g}>
          <EtiquetaGrupo grupo={g} />
          <span className="leyenda-grupos-texto">{explicacion(GRUPOS[g].ayuda)}</span>
        </li>
      ))}
    </ul>
  );
}
