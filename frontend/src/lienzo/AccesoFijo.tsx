/**
 * AccesoFijo.tsx — UX1 · En una columna (celular y tablet), la acción que toca queda siempre a la vista: una barra abajo
 * con cómo está la pieza y un botón. Se esconde sola cuando el panel de verdad entra en la pantalla. En PC no aparece:
 * ahí el panel ya está al lado del lienzo.
 */
import { useEffect, useState } from "react";

interface Props {
  /** Selector del panel al que lleva. */
  readonly destino: string;
  readonly texto: string;
  readonly boton: string;
  readonly tono: "listo" | "falta";
}

export function AccesoFijo({ destino, texto, boton, tono }: Props) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const panel = document.querySelector(destino);
    if (!panel || typeof IntersectionObserver === "undefined") return;
    // Solo mientras el panel está más abajo: si la persona ya lo pasó, no hace falta.
    const observador = new IntersectionObserver(([e]) => setVisible(e !== undefined && !e.isIntersecting && e.boundingClientRect.top > 0), {
      rootMargin: "0px 0px -120px 0px",
    });
    observador.observe(panel);
    return () => observador.disconnect();
  }, [destino]);

  if (!visible) return null;
  return (
    <div className={`acceso-fijo acceso-fijo-${tono}`}>
      <span role="status">{texto}</span>
      <button
        type="button"
        className={tono === "listo" ? "boton boton--decision" : "boton boton--principal"}
        onClick={() => document.querySelector(destino)?.scrollIntoView({ block: "start", behavior: "smooth" })}
      >
        {boton} <span aria-hidden="true">↓</span>
      </button>
    </div>
  );
}
