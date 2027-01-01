/**
 * AccionesPieza.tsx — UF3 · Lo que se puede hacer con una pieza: cancelarla mientras se genera, repetirla y borrarla.
 * Las mismas acciones en «Mis piezas» y dentro de la pieza. Borrar pregunta en el mismo lugar: no se puede deshacer.
 */
import { useState } from "react";
import { borrarPieza, prepararOtraIgual } from "./repetir.ts";

/** curso: se está generando · decidir: espera a la persona · mal: se rechazó o falló · bien: terminó aprobada. */
export type Momento = "curso" | "decidir" | "mal" | "bien";

interface Props {
  runId: string;
  momento: Momento;
  corto?: boolean; // en la galería, las dos entran en un renglón de la tarjeta
  onRepetir: () => void; // el formulario ya quedó completado: falta abrirlo
  onBorrada: () => void;
}

export function AccionesPieza({ runId, momento, corto = false, onRepetir, onBorrada }: Props) {
  const [pregunta, setPregunta] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function hacer(tarea: () => ReturnType<typeof borrarPieza>, alTerminar: () => void) {
    setOcupado(true);
    setError(null);
    const r = await tarea();
    setOcupado(false);
    if (r.ok) return alTerminar();
    setPregunta(false);
    setError(r.error);
  }

  const cancela = momento === "curso";
  return (
    <div className="pieza-acciones">
      {pregunta ? (
        <div role="group" aria-label={cancela ? "Cancelar la pieza" : "Borrar la pieza"} className="pieza-pregunta">
          <span>{cancela ? "¿Cancelarla? Se pierde lo que lleva hecho." : "¿Borrarla con sus fotos y su video? No se puede deshacer."}</span>
          <button type="button" className="boton boton--peligro boton--chico" disabled={ocupado} aria-busy={ocupado}
            onClick={() => void hacer(() => borrarPieza(runId), onBorrada)}>
            {cancela ? "Sí, cancelar" : "Sí, borrar"}
          </button>
          <button type="button" className="boton boton--secundaria boton--chico" disabled={ocupado} autoFocus onClick={() => setPregunta(false)}>
            {cancela ? "Seguir" : "No"}
          </button>
        </div>
      ) : (
        <>
          {(momento === "bien" || momento === "mal") && (
            <button type="button" className="boton boton--secundaria boton--chico" disabled={ocupado} aria-busy={ocupado}
              title="Abre el formulario con lo mismo que elegiste"
              onClick={() => void hacer(() => prepararOtraIgual(runId), onRepetir)}>
              {momento === "mal" ? (corto ? "Reintentar" : "Intentar de nuevo") : corto ? "Otra igual" : "Hacer otra igual"}
            </button>
          )}
          <button type="button" className="boton boton--sutil boton--chico" disabled={ocupado} onClick={() => setPregunta(true)}>
            {cancela ? "Cancelar" : "Borrar"}
          </button>
        </>
      )}
      {error && <p role="alert" className="pieza-error">{error}</p>}
    </div>
  );
}
