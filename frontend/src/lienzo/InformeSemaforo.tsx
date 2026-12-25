/**
 * InformeSemaforo.tsx — UX1 · Cómo quedó la pieza, en un solo mensaje (`mensajeDecision.ts`): el titular, la razón y,
 * si falta algo, una fila por arreglo con su botón. Quien decide si se puede aprobar es el servidor.
 */
import { UNIDAD_SLIDE, type Unidad } from "./fase.ts";
import { textoPlazo, type MensajeDecision } from "./mensajeDecision.ts";

interface Props {
  readonly mensaje: MensajeDecision;
  /** Slides con observaciones que no impiden aprobar. */
  readonly avisos: readonly number[];
  readonly hasta?: string | null;
  readonly unidad?: Unidad;
  /** La pieza tiene más de una página: cada arreglo dice cuál es. */
  readonly varios?: boolean;
  readonly onVer?: (slide: number) => void;
}

export function InformeSemaforo({ mensaje, avisos, hasta, unidad = UNIDAD_SLIDE, varios = true, onVer }: Props) {
  const plazo = textoPlazo(hasta);
  return (
    <section className="semaforo" aria-label="Cómo quedó">
      <div className={`decision-mensaje decision-${mensaje.listo ? "listo" : "falta"}`}>
        <span className="decision-icono" aria-hidden="true">{mensaje.listo ? "✓" : "!"}</span>
        <div>
          <p className="decision-titulo">{mensaje.titulo}</p>
          {mensaje.detalle && <p className="decision-detalle">{mensaje.detalle}</p>}
        </div>
      </div>
      {mensaje.pendientes.length > 0 && (
        <ul className="decision-pendientes">
          {mensaje.pendientes.map((p) => (
            <li key={p.slide}>
              <p>
                {varios && <strong>{unidad.uno} {p.slide}. </strong>}
                {p.porque}
                {p.otros > 0 && <span className="decision-otros"> (y {p.otros} más)</span>}
              </p>
              {onVer && (
                <button type="button" className="boton boton--secundaria boton--chico" onClick={() => onVer(p.slide)}
                  aria-label={`Arreglar ${unidad.el} ${p.slide}`}>
                  Arreglar
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {avisos.length > 0 && (
        <p className="decision-detalle">
          Hay sugerencias que no impiden aprobar en {avisos.length === 1 ? unidad.el : unidad.los} {avisos.join(", ")}.
        </p>
      )}
      {plazo && <p className="decision-detalle">{plazo}</p>}
    </section>
  );
}
