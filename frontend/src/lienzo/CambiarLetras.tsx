/**
 * CambiarLetras.tsx — Con el carrusel ya aprobado, cambiar el efecto de las letras grandes sin volver a generarlo.
 *
 * Muestra los efectos que tiene el diseño del run (su card.json) más «Sin efecto»; tocar uno lo aplica al instante en
 * el lienzo y lo guarda (`ajustesRun.ts`), así la descarga sale igual. No toca textos ni citas: el sello sigue valiendo.
 */
import { useEffect, useState } from "react";
import { pedirPlantillas } from "../generar/api.ts";
import type { EfectoAjuste } from "./ajustesRun.ts";

type Opcion = { id: EfectoAjuste; nombre: string };

export function CambiarLetras({
  plantillaId, actual, error, onCambiar,
}: {
  plantillaId: string;
  actual: EfectoAjuste;
  error: string | null;
  onCambiar: (efecto: EfectoAjuste) => void;
}) {
  const [opciones, setOpciones] = useState<Opcion[] | null>(null);
  useEffect(() => {
    let vivo = true;
    void pedirPlantillas().then((r) => {
      if (!vivo || !r.ok) return;
      const efectos = r.datos.find((p) => p.id === plantillaId)?.efectos ?? [];
      setOpciones(efectos.length ? [...efectos, { id: "ninguno", nombre: "Sin efecto" }] : []);
    });
    return () => {
      vivo = false;
    };
  }, [plantillaId]);

  if (!opciones?.length) return null;
  const nombreActual = opciones.find((o) => o.id === actual)?.nombre ?? "Sin efecto";
  return (
    <details className="mas-opciones cambiar-letras">
      <summary>
        <span className="mas-opciones-titulo">Letras del carrusel</span>
        <span className="mas-opciones-resumen">{nombreActual}</span>
      </summary>
      <div className="submenu-plantilla" role="group" aria-label="Efecto de las letras">
        <div className="submenu-fila">
          <p className="submenu-ayuda">¿No te gusta cómo se ven los títulos? Elegí otro efecto: cambia al instante y se descarga así. Los textos y las citas no cambian.</p>
          <div className="segmentos">
            {opciones.map((o) => (
              <label key={o.id} className={actual === o.id ? "segmento segmento-activo" : "segmento"}>
                <input type="radio" name="efecto-final" checked={actual === o.id} onChange={() => onCambiar(o.id)} />
                <span className="submenu-opcion">
                  {o.id !== "ninguno" && (
                    <span className={`muestra-efecto muestra-efecto--${o.id}`} data-texto="Aa" aria-hidden="true">Aa</span>
                  )}
                  {o.nombre}
                </span>
              </label>
            ))}
          </div>
          {error && <p role="alert" className="cambiar-letras-error">{error}</p>}
        </div>
      </div>
    </details>
  );
}
