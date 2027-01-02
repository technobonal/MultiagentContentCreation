/**
 * RetocarDiseno.tsx — Con el carrusel o el póster ya aprobado, cambiar sus colores (las paletas del diseño) o el efecto de las
 * letras grandes, sin volver a generarlo.
 *
 * Las opciones salen de la ficha del diseño del run (sus paletas, pensadas para que se lea bien, y sus efectos, más
 * «Sin efecto»). Tocar una la aplica al instante en el lienzo y la guarda (`ajustesRun.ts`), así la descarga sale
 * igual. No toca textos ni citas: el sello sigue valiendo.
 */
import { useEffect, useState } from "react";
import { pedirPlantillas, type Plantilla } from "../generar/api.ts";
import type { CambioAjuste, EfectoAjuste } from "./ajustesRun.ts";

const nombreCorto = (nombre: string) => nombre.replace(/\s*\(.*\)$/, "");

export function RetocarDiseno({
  pieza, plantillaId, efecto, variante, error, onCambiar,
}: {
  pieza: "carrusel" | "póster";
  plantillaId: string;
  efecto: EfectoAjuste;
  variante: string | null;
  error: string | null;
  onCambiar: (cambio: CambioAjuste) => void;
}) {
  const [ficha, setFicha] = useState<Plantilla | null>(null);
  useEffect(() => {
    let vivo = true;
    void pedirPlantillas().then((r) => {
      if (vivo && r.ok) setFicha(r.datos.find((p) => p.id === plantillaId) ?? null);
    });
    return () => {
      vivo = false;
    };
  }, [plantillaId]);

  if (!ficha) return null;
  const paletas = ficha.variantes ?? [];
  const efectos: { id: EfectoAjuste; nombre: string }[] = ficha.efectos?.length
    ? [...ficha.efectos, { id: "ninguno", nombre: "Sin efecto" }]
    : [];
  // La primera paleta es la original del diseño: un run sin paleta registrada la tiene.
  const paletaActual = variante ?? paletas[0]?.id ?? null;

  return (
    <>
      {paletas.length > 1 && (
        <details className="mas-opciones retocar-diseno">
          <summary>
            <span className="mas-opciones-titulo">Colores del {pieza}</span>
            <span className="mas-opciones-resumen">{nombreCorto(paletas.find((p) => p.id === paletaActual)?.nombre ?? "")}</span>
          </summary>
          <div className="submenu-plantilla" role="group" aria-label={`Colores del ${pieza}`}>
            <div className="submenu-fila">
              <p className="submenu-ayuda">Las paletas de este diseño, todas pensadas para que se lea bien. Cambia al instante y se descarga así.</p>
              <div className="segmentos">
                {paletas.map((p) => (
                  <label key={p.id} className={paletaActual === p.id ? "segmento segmento-activo" : "segmento"}>
                    <input
                      type="radio"
                      name="paleta-final"
                      checked={paletaActual === p.id}
                      onChange={() => onCambiar({ variante: { id: p.id, reemplazos: p.reemplazos ?? {} } })}
                    />
                    <span className="submenu-opcion">
                      <span
                        className="color-muestra retocar-muestra"
                        aria-hidden="true"
                        style={p.colores.length ? { background: `conic-gradient(${[...p.colores, p.colores[0]].join(", ")})` } : undefined}
                      />
                      {nombreCorto(p.nombre)}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </details>
      )}
      {efectos.length > 0 && (
        <details className="mas-opciones retocar-diseno">
          <summary>
            <span className="mas-opciones-titulo">Letras del {pieza}</span>
            <span className="mas-opciones-resumen">{efectos.find((o) => o.id === efecto)?.nombre ?? "Sin efecto"}</span>
          </summary>
          <div className="submenu-plantilla" role="group" aria-label="Efecto de las letras">
            <div className="submenu-fila">
              <p className="submenu-ayuda">{pieza === "póster" ? "¿No te gusta cómo se ve el título?" : "¿No te gusta cómo se ven los títulos?"} Elige otro efecto: cambia al instante y se descarga así. Los textos y las citas no cambian.</p>
              <div className="segmentos">
                {efectos.map((o) => (
                  <label key={o.id} className={efecto === o.id ? "segmento segmento-activo" : "segmento"}>
                    <input type="radio" name="efecto-final" checked={efecto === o.id} onChange={() => onCambiar({ efecto: o.id })} />
                    <span className="submenu-opcion">
                      {o.id !== "ninguno" && (
                        <span className={`muestra-efecto muestra-efecto--${o.id}`} data-texto="Aa" aria-hidden="true">Aa</span>
                      )}
                      {o.nombre}
                    </span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        </details>
      )}
      {error && <p role="alert" className="retocar-error">{error}</p>}
    </>
  );
}
