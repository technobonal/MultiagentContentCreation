/**
 * «Lecciones para los agentes» (plan M3.6b): lo que el sistema aprendió de cada problema, para que una persona decida.
 *
 * Por decidir: Aprobar (entra al prompt del agente en el próximo run) o Descartar (no vuelve a aparecer).
 * Aprobadas: Revocar (deja de viajar al prompt). Cada lección muestra su evidencia: de dónde salió.
 */
import { useEffect, useState } from "react";
import { EtiquetaGrupo } from "./EtiquetaGrupo.tsx";
import { avisoLeccion, EJEMPLO_LECCION } from "./calidadLeccion.ts";
import { decidirLeccion } from "./api.ts";
import type { Aprendizaje, DecisionLeccion, Leccion } from "./api.ts";
import { nombreAgente } from "./numeros.ts";

type Lecciones = Aprendizaje["lecciones"];

const clave = (l: Leccion) => `${l.agente}|${l.texto}`;

// Segundos que queda visible «Deshacer» tras decidir.
const DESHACER_SEG = 10;
const HECHO: Record<DecisionLeccion, string> = { aprobada: "Aprobada", descartada: "Descartada", candidata: "Vuelve a «Por decidir»" };

function Fila({
  leccion, ocupada, acciones, revisar = false,
}: {
  leccion: Leccion;
  ocupada: boolean;
  revisar?: boolean; // muestra el aviso si el texto no parece una lección (por decidir y aprobadas)
  // Rol del sistema de botones (SPEC §11): aprobar es la acción siguiente; descartar y revocar quitan algo.
  acciones: { etiqueta: string; estado: DecisionLeccion; rol: "principal" | "secundaria" | "peligro" }[];
}) {
  const aviso = revisar ? avisoLeccion(leccion.texto) : null;
  return (
    <li className="leccion">
      <div className="leccion-cuerpo">
        <span className="leccion-agente">{nombreAgente(leccion.agente)}</span>
        <p className="leccion-texto">{leccion.texto}</p>
        {aviso && <p className="leccion-aviso">⚠ {aviso}</p>}
        {leccion.evidencia && <p className="leccion-evidencia">{leccion.evidencia}</p>}
      </div>
      <div className="leccion-acciones">
        {acciones.map((a) => (
          <button
            key={a.estado}
            type="button"
            className={`boton boton--chico boton--${a.rol}`}
            disabled={ocupada}
            data-estado={a.estado}
            data-clave={clave(leccion)}
          >
            {a.etiqueta}
          </button>
        ))}
      </div>
    </li>
  );
}

export function LeccionesAgentes({ lecciones, onCambio }: { lecciones: Lecciones; onCambio: () => void }) {
  const [ocupada, setOcupada] = useState<string | null>(null); // clave de la lección que se está guardando
  const [error, setError] = useState<string | null>(null);
  // Última decisión, para poder deshacerla unos segundos (una lección aprobada por error cambia el prompt).
  const [ultima, setUltima] = useState<{ leccion: Leccion; estado: DecisionLeccion; previo: DecisionLeccion } | null>(null);
  useEffect(() => {
    if (!ultima) return;
    const id = setTimeout(() => setUltima(null), DESHACER_SEG * 1000);
    return () => clearTimeout(id);
  }, [ultima]);
  const todas = [...lecciones.pendientes, ...lecciones.aprobadas, ...lecciones.descartadas];

  // Un solo manejador para todos los botones (cada uno dice qué lección y qué decisión).
  async function alTocar(e: React.MouseEvent<HTMLElement>) {
    const boton = (e.target as HTMLElement).closest("button[data-estado]") as HTMLButtonElement | null;
    const leccion = boton && todas.find((l) => clave(l) === boton.dataset.clave);
    if (!boton || !leccion) return;
    setOcupada(clave(leccion));
    setError(null);
    const estado = boton.dataset.estado as DecisionLeccion;
    const previo: DecisionLeccion = leccion.estado === "aprobada" || leccion.estado === "descartada" ? leccion.estado : "candidata";
    const r = await decidirLeccion(leccion, estado);
    setOcupada(null);
    if (r.ok) {
      setUltima({ leccion, estado, previo });
      onCambio();
    } else setError(r.error);
  }

  async function deshacer() {
    if (!ultima) return;
    const r = await decidirLeccion(ultima.leccion, ultima.previo);
    setUltima(null);
    if (r.ok) onCambio();
    else setError(r.error);
  }

  const fila = (l: Leccion, acciones: Parameters<typeof Fila>[0]["acciones"], revisar = false) => (
    <Fila key={clave(l)} leccion={l} ocupada={ocupada === clave(l)} acciones={acciones} revisar={revisar} />
  );

  return (
    <section className="tarjeta-panel tarjeta-oscura" aria-labelledby="titulo-lecciones" onClick={alTocar}>
      <header className="panel-cabecera">
        <EtiquetaGrupo grupo="llm" />
        <h3 id="titulo-lecciones">Lecciones para los agentes</h3>
        <span className="panel-nota">
          Salen de cada problema. Las que apruebes las usa el agente desde la próxima pieza (hasta{" "}
          {lecciones.tope_por_agente} por agente)
        </span>
      </header>

      <p className="leccion-ejemplo">
        <strong>Una buena lección</strong> dice qué hacer distinto y sirve para cualquier carrusel, por ejemplo:{" "}
        «{EJEMPLO_LECCION}». Un problema copiado de una pieza o una opinión («me parece bien») no le enseñan nada al agente.
      </p>

      {ultima && (
        <p className="leccion-hecho" role="status">
          <span>
            {HECHO[ultima.estado]}: «{ultima.leccion.texto.length > 60 ? `${ultima.leccion.texto.slice(0, 60)}…` : ultima.leccion.texto}»
          </span>
          <button type="button" className="boton boton--sutil boton--chico" onClick={(e) => (e.stopPropagation(), void deshacer())}>
            ↶ Deshacer
          </button>
        </p>
      )}

      {error && (
        <p className="leccion-error" role="alert">
          {error}
        </p>
      )}

      <h4 className="lecciones-subtitulo">Por decidir ({lecciones.pendientes.length})</h4>
      {lecciones.pendientes.length === 0 ? (
        <p className="panel-vacio">Nada nuevo por decidir. Aparecen aquí cuando un error se repite o rechazas un carrusel.</p>
      ) : (
        <ul className="lecciones">
          {lecciones.pendientes.map((l) =>
            fila(l, [
              { etiqueta: "✓ Aprobar", estado: "aprobada", rol: "principal" },
              { etiqueta: "Descartar", estado: "descartada", rol: "peligro" },
            ], true),
          )}
        </ul>
      )}

      <h4 className="lecciones-subtitulo">Aprobadas, en uso ({lecciones.aprobadas.length})</h4>
      {lecciones.aprobadas.length === 0 ? (
        <p className="panel-vacio">Todavía ninguna: los agentes trabajan con sus instrucciones de siempre.</p>
      ) : (
        <ul className="lecciones">{lecciones.aprobadas.map((l) => fila(l, [{ etiqueta: "Revocar", estado: "candidata", rol: "peligro" }], true))}</ul>
      )}

      {lecciones.descartadas.length > 0 && (
        <details className="lecciones-descartadas">
          <summary>Descartadas ({lecciones.descartadas.length})</summary>
          <ul className="lecciones">
            {lecciones.descartadas.map((l) => fila(l, [{ etiqueta: "Volver a decidir", estado: "candidata", rol: "secundaria" }]))}
          </ul>
        </details>
      )}
    </section>
  );
}
