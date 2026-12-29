/**
 * Submenú de la plantilla elegida: paleta de color y forma. Se abre debajo de las tarjetas al tocar una plantilla
 * que las tiene (hoy Geométrica y Cápsula). «Automático»: la paleta es la original del diseño (2026-12-24); la forma se sortea en cada run. Radios nativos:
 * teclado y lector de pantalla gratis; cada color se ve como muestra, no solo como nombre.
 */
import { nombreCorto, nombrePlantilla, tieneSubmenu, type Pedido, type Plantilla } from "./api.ts";

export function SubmenuPlantilla({
  plantilla,
  variante,
  composicion,
  onCambiar,
  nombre = "variante",
}: {
  plantilla: Plantilla | undefined;
  variante: string;
  composicion: string;
  onCambiar: (p: Partial<Pedido>) => void;
  nombre?: string; // grupo de radios: «Tu marca» convive con el formulario
}) {
  if (!plantilla || !tieneSubmenu(plantilla)) return null;
  const variantes = plantilla.variantes ?? [];
  const formas = plantilla.composiciones ?? [];
  return (
    <div className="submenu-plantilla" role="group" aria-label={`Opciones de ${nombrePlantilla(plantilla.id)}`}>
      {variantes.length > 1 && (
        <div className="submenu-fila">
          {/* Una fila de puntos de color: el nombre, solo del elegido (al lado de la pregunta) y en el globo. */}
          <span className="submenu-titulo">
            ¿Qué colores?{" "}
            <span className="colores-elegido">
              {variante === "auto" ? "Automático" : nombreCorto(variantes.find((v) => v.id === variante)?.nombre ?? "")}
            </span>
          </span>
          <div className="colores-puntos">
            {[{ id: "auto", nombre: "Automático: la original del diseño", colores: [] as string[] }, ...variantes].map((v) => (
              <label key={v.id} className={variante === v.id ? "color-punto elegido" : "color-punto"} title={v.nombre}>
                <input
                  type="radio"
                  name={nombre}
                  checked={variante === v.id}
                  onChange={() => onCambiar({ variante: v.id })}
                />
                <span
                  className={v.id === "auto" ? "color-muestra color-auto" : "color-muestra"}
                  aria-hidden="true"
                  style={v.colores.length > 0 ? { background: `conic-gradient(${[...v.colores, v.colores[0]].join(", ")})` } : undefined}
                >
                  {v.id === "auto" ? "✦" : null}
                </span>
                <span className="solo-lector">{v.id === "auto" ? "Automático" : nombreCorto(v.nombre)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {formas.length > 1 && (
        <div className="submenu-fila">
          <span className="submenu-titulo">¿Qué forma?</span>
          <div className="segmentos">
            {[{ id: "auto", nombre: "Automática" }, ...formas].map((c) => (
              <label key={c.id} className={composicion === c.id ? "segmento segmento-activo" : "segmento"}>
                <input
                  type="radio"
                  name="composicion"
                  checked={composicion === c.id}
                  onChange={() => onCambiar({ composicion: c.id })}
                />
                {c.id === "auto" ? "Automática" : c.nombre.replace("Hexagonos", "Hexágonos")}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
