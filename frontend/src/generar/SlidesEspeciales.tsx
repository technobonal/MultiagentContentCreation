/**
 * Más opciones del carrusel: slides extra y estilo del título. Valen con cualquier plantilla, también con «Automática».
 *
 * Divulgación progresiva: es opcional y viene plegado; el resumen dice qué está elegido sin abrirlo, así quien entra por
 * primera vez no tiene que decidir nada. Los slides son casillas (marcan lo que el agente PUEDE usar, no lo que va a
 * salir; lo decide según la fuente). El estilo del título es uno solo (radios). Tocar algo lo muestra en la vista previa.
 */
import type { EfectoTexto, Molde } from "../timeline/types.ts";
import type { Pedido } from "./api.ts";

export const MOLDES: readonly { id: Molde; nombre: string; ayuda: string; icono: string }[] = [
  { id: "dato", nombre: "Dato gigante", ayuda: "si la fuente trae una cifra", icono: "15" },
  { id: "comparacion", nombre: "Comparación", ayuda: "si compara dos cosas", icono: "A|B" },
  { id: "lista", nombre: "Lista", ayuda: "si enumera 4 cosas o más", icono: "☑" },
];

export const EFECTOS: readonly { id: "auto" | EfectoTexto | "ninguno"; nombre: string }[] = [
  { id: "auto", nombre: "Automático" },
  { id: "marcador", nombre: "Marcador" },
  { id: "bloque3d", nombre: "Bloque 3D" },
  { id: "corte", nombre: "Corte" },
  { id: "trama", nombre: "Trama" },
  { id: "ninguno", nombre: "Sin efecto" },
];

/** Lo que se ve en la línea plegada: «3 slides extra · título automático». */
export function resumenOpciones(moldes: readonly Molde[], efecto: Pedido["efecto"] = "auto"): string {
  const slides = moldes.length === 0 ? "sin slides extra" : `${moldes.length} slide${moldes.length > 1 ? "s" : ""} extra`;
  const nombre = EFECTOS.find((e) => e.id === efecto)?.nombre ?? "Automático";
  return `${slides} · título ${nombre.toLocaleLowerCase()}`;
}

export function SlidesEspeciales({
  moldes = MOLDES.map((m) => m.id),
  efecto = "auto",
  onCambiar,
  onVer,
}: {
  moldes?: readonly Molde[];
  efecto?: Pedido["efecto"];
  onCambiar: (p: Partial<Pedido>) => void;
  /** Muestra un slide especial (o la portada, con null) en la vista previa. */
  onVer: (molde: Molde | null) => void;
}) {
  return (
    <details className="mas-opciones">
      <summary>
        <span className="mas-opciones-titulo">
          Más opciones <span className="paso-opcional">(opcional)</span>
        </span>
        <span className="mas-opciones-resumen">{resumenOpciones(moldes, efecto)}</span>
      </summary>
      <div className="submenu-plantilla" role="group" aria-label="Slides extra y estilo del título">
        <div className="submenu-fila">
          <span className="submenu-titulo">¿Slides extra?</span>
          <p className="submenu-ayuda">El agente pone uno en el slide 3 o 4 solo si tu fuente da para eso.</p>
          <div className="segmentos">
            {MOLDES.map((m) => {
              const activo = moldes.includes(m.id);
              return (
                <label key={m.id} className={activo ? "segmento segmento-activo" : "segmento"} title={`${m.nombre}: ${m.ayuda}`}>
                  <input
                    type="checkbox"
                    checked={activo}
                    onChange={() => {
                      onCambiar({ moldes: MOLDES.map((x) => x.id).filter((id) => (id === m.id ? !activo : moldes.includes(id))) });
                      if (!activo) onVer(m.id);
                    }}
                  />
                  <span className="submenu-opcion">
                    <span className="casilla" aria-hidden="true">{activo ? "✓" : ""}</span>
                    <span className="molde-icono" aria-hidden="true">{m.icono}</span>
                    {m.nombre}
                  </span>
                </label>
              );
            })}
          </div>
          {moldes.length > 0 && (
            <p className="submenu-ayuda">
              Ver ejemplo:
              {MOLDES.filter((m) => moldes.includes(m.id)).map((m) => (
                <button key={m.id} type="button" className="submenu-ver" onClick={() => onVer(m.id)}>
                  {m.nombre}
                </button>
              ))}
            </p>
          )}
        </div>
        <div className="submenu-fila">
          <span className="submenu-titulo">¿Estilo del título?</span>
          <p className="submenu-ayuda">Cambia la letra del título de la portada y de la cifra gigante.</p>
          <div className="segmentos">
            {EFECTOS.map((e) => (
              <label key={e.id} className={efecto === e.id ? "segmento segmento-activo" : "segmento"}>
                <input
                  type="radio"
                  name="efecto"
                  checked={efecto === e.id}
                  onChange={() => {
                    onCambiar({ efecto: e.id });
                    onVer(null);
                  }}
                />
                <span className="submenu-opcion">
                  {e.id !== "auto" && e.id !== "ninguno" && (
                    <span className={`muestra-efecto muestra-efecto--${e.id}`} data-texto="Aa" aria-hidden="true">Aa</span>
                  )}
                  {e.nombre}
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}
