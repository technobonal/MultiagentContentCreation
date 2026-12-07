/**
 * Filtros de la pestaña Aprendizaje (plan M3.3): una sola fila arriba, se aplican al cambiar.
 *
 * Las opciones salen del historial (nunca se ofrece un valor sin runs). «Limpiar filtros» solo se activa si hay
 * algo filtrado, y dice cuántos filtros están puestos.
 */
import type { Aprendizaje, Filtros } from "./api.ts";
import { nombreAgente } from "./numeros.ts";

type Disponibles = Aprendizaje["filtros"]["disponibles"];

export function FiltrosAprendizaje({
  filtros,
  disponibles,
  onCambiar,
}: {
  filtros: Filtros;
  disponibles: Disponibles;
  onCambiar: (f: Filtros) => void;
}) {
  const activos = Object.values(filtros).filter(Boolean).length;
  const poner = (clave: keyof Filtros, valor: string) => onCambiar({ ...filtros, [clave]: valor || undefined });

  return (
    <form className="filtros" aria-label="Filtros" onSubmit={(e) => e.preventDefault()}>
      <label>
        Fuente
        <select value={filtros.fuente ?? ""} onChange={(e) => poner("fuente", e.currentTarget.value)}>
          <option value="">Todas</option>
          {disponibles.fuentes.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
      </label>
      <label>
        Plantilla
        <select value={filtros.plantilla ?? ""} onChange={(e) => poner("plantilla", e.currentTarget.value)}>
          <option value="">Todas</option>
          {disponibles.plantillas.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </label>
      <label>
        Agente
        <select value={filtros.agente ?? ""} onChange={(e) => poner("agente", e.currentTarget.value)}>
          <option value="">Todos</option>
          {disponibles.agentes.map((a) => (
            <option key={a} value={a}>
              {nombreAgente(a)}
            </option>
          ))}
        </select>
      </label>
      <label>
        Desde
        <input
          type="date"
          value={filtros.desde ?? ""}
          min={disponibles.desde ?? undefined}
          max={filtros.hasta ?? disponibles.hasta ?? undefined}
          onChange={(e) => poner("desde", e.currentTarget.value)}
        />
      </label>
      <label>
        Hasta
        <input
          type="date"
          value={filtros.hasta ?? ""}
          min={filtros.desde ?? disponibles.desde ?? undefined}
          max={disponibles.hasta ?? undefined}
          onChange={(e) => poner("hasta", e.currentTarget.value)}
        />
      </label>
      <button type="button" className="boton boton--sutil boton--chico filtros-limpiar" disabled={activos === 0} onClick={() => onCambiar({})}>
        {activos > 0 ? `Limpiar filtros (${activos})` : "Sin filtros"}
      </button>
    </form>
  );
}
