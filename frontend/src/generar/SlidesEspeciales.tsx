/**
 * Más opciones del carrusel: slides extra y estilo del título. Valen con cualquier plantilla, también con «Automática».
 *
 * Divulgación progresiva: es opcional y viene plegado; el resumen dice qué está elegido sin abrirlo, así quien entra por
 * primera vez no tiene que decidir nada. Los slides son casillas (marcan lo que el agente PUEDE usar, no lo que va a
 * salir; lo decide según la fuente). El estilo del título es uno solo (radios). Tocar algo lo muestra en la vista previa.
 */
import type { ReactNode } from "react";
import type { EfectoTexto, Molde } from "../timeline/types.ts";
import type { Pedido } from "./api.ts";

export const MOLDES: readonly { id: Molde; nombre: string; ayuda: string; icono: string }[] = [
  { id: "dato", nombre: "Dato gigante", ayuda: "si la fuente trae una cifra", icono: "15" },
  { id: "comparacion", nombre: "Comparación", ayuda: "si compara dos cosas", icono: "A|B" },
  { id: "lista", nombre: "Lista", ayuda: "si enumera 4 cosas o más", icono: "☑" },
  { id: "carta", nombre: "Carta coleccionable", ayuda: "si presenta una cosa con 3 rasgos (en los diseños que la tienen)", icono: "✦" },
];

export const EFECTOS: readonly { id: "auto" | EfectoTexto | "ninguno"; nombre: string }[] = [
  { id: "auto", nombre: "Automático" },
  { id: "marcador", nombre: "Marcador" },
  { id: "bloque3d", nombre: "Bloque 3D" },
  { id: "corte", nombre: "Corte" },
  { id: "trama", nombre: "Trama" },
  { id: "holografico", nombre: "Holográfico" },
  { id: "aurora", nombre: "Aurora" },
  { id: "neon", nombre: "Neón" },
  { id: "purpurina", nombre: "Purpurina" },
  { id: "galaxia", nombre: "Galaxia" },
  { id: "lava", nombre: "Lava" },
  { id: "liquido", nombre: "Líquido" },
  { id: "inflado", nombre: "Inflado" },
  { id: "peluche", nombre: "Peluche" },
  { id: "gelatina", nombre: "Gelatina" },
  { id: "eclipse", nombre: "Eclipse" },
  { id: "ninguno", nombre: "Sin efecto" },
];

/** Lo que se ve con la tarjeta plegada: «Dato gigante, Lista» o «Ninguno». */
export function resumenSlides(moldes: readonly Molde[]): string {
  const nombres = MOLDES.filter((m) => moldes.includes(m.id)).map((m) => m.nombre);
  return nombres.length === MOLDES.length ? "Todos" : nombres.length === 0 ? "Ninguno" : nombres.join(", ");
}

const OPCIONES_MASCOTA = [
  { valor: true, nombre: "Con Kira" },
  { valor: false, nombre: "Sin mascota" },
] as const;

/** Lo que se ve con la tarjeta plegada: el nombre del efecto elegido. */
export const resumenEfecto = (efecto: Pedido["efecto"] = "auto") => EFECTOS.find((e) => e.id === efecto)?.nombre ?? "Automático";

/** Los slides elegidos que el diseño actual no dibuja, con los diseños que sí (para avisar en vez de no hacer nada). */
export function moldesFaltantes(
  elegidos: readonly Molde[],
  diseno: { moldes?: { id: Molde }[] } | undefined,
  disenos: readonly { id: string; moldes?: { id: Molde }[] }[],
): { molde: Molde; nombre: string; en: string[] }[] {
  if (!diseno) return [];
  const tiene = (d: { moldes?: { id: Molde }[] }, m: Molde) => (d.moldes ?? []).some((x) => x.id === m);
  return MOLDES.filter((m) => elegidos.includes(m.id) && !tiene(diseno, m.id)).map((m) => ({
    molde: m.id,
    nombre: m.nombre,
    en: disenos.filter((d) => tiene(d, m.id)).map((d) => d.id),
  }));
}

export function SlidesEspeciales({
  moldes = MOLDES.map((m) => m.id),
  efecto = "auto",
  mascota = true,
  faltantes = [],
  nombreDiseno = (id: string) => id,
  onCambiar,
  onVer,
}: {
  moldes?: readonly Molde[];
  efecto?: Pedido["efecto"];
  /** Kira en cada slide (sin valor, sí). */
  mascota?: boolean;
  /** Slides elegidos que el diseño actual no tiene (`moldesFaltantes`). */
  faltantes?: readonly { molde: Molde; nombre: string; en: string[] }[];
  nombreDiseno?: (id: string) => string;
  onCambiar: (p: Partial<Pedido>) => void;
  /** Muestra un slide especial (o la portada, con null) en la vista previa. */
  onVer: (molde: Molde | null) => void;
}) {
  const sinDibujo = new Set(faltantes.map((f) => f.molde));
  return (
    <>
    {/* Dos tarjetas aparte (pedido de Frank): QUÉ slides puede sumar el agente y CÓMO se ven las letras. */}
    <details className="mas-opciones">
      <summary>
        <span className="mas-opciones-titulo">
          Slides extra <span className="paso-opcional">(opcional)</span>
        </span>
        <span className="mas-opciones-resumen">{resumenSlides(moldes)}</span>
      </summary>
      <div className="submenu-plantilla" role="group" aria-label="Slides extra">
        <div className="submenu-fila">
          <p className="submenu-ayuda">Comparación, lista, dato gigante o carta coleccionable: el agente pone uno en el slide 3 o 4 solo si tu documento da para eso.</p>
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
              {MOLDES.filter((m) => moldes.includes(m.id) && !sinDibujo.has(m.id)).map((m) => (
                <button key={m.id} type="button" className="submenu-ver" onClick={() => onVer(m.id)}>
                  {m.nombre}
                </button>
              ))}
            </p>
          )}
          {faltantes.map((f) => (
            <p key={f.molde} className="submenu-ayuda submenu-aviso" role="status">
              {f.nombre}: este diseño no la tiene{f.en.length ? "; está en " : "."}
              {f.en.map((id) => (
                <button key={id} type="button" className="submenu-ver" onClick={() => { onCambiar({ plantilla: id, variante: "auto", composicion: "auto" }); onVer(f.molde); }}>
                  {nombreDiseno(id)}
                </button>
              ))}
            </p>
          ))}
        </div>
      </div>
    </details>
    <LetrasConEfecto
      efecto={efecto}
      ayuda="El mismo efecto en todos los títulos del carrusel y en la cifra gigante. Los textos chicos quedan normales para que se lean bien."
      onCambiar={onCambiar}
      onVer={() => onVer(null)}
    />
    <details className="mas-opciones">
      <summary>
        <span className="mas-opciones-titulo">
          Mascota <span className="paso-opcional">(opcional)</span>
        </span>
        <span className="mas-opciones-resumen">{mascota ? "Con Kira" : "Sin mascota"}</span>
      </summary>
      <div className="submenu-plantilla" role="group" aria-label="Mascota">
        <div className="submenu-fila">
          <p className="submenu-ayuda">Kira, la mascota de Fidalia, acompaña cada slide chiquita y sin tapar nada. Aventura Kira la lleva siempre.</p>
          <div className="segmentos">
            {OPCIONES_MASCOTA.map((o) => (
              <label key={o.nombre} className={mascota === o.valor ? "segmento segmento-activo" : "segmento"}>
                <input
                  type="radio"
                  name="mascota"
                  checked={mascota === o.valor}
                  onChange={() => {
                    onCambiar({ mascota: o.valor });
                    onVer(null);
                  }}
                />
                <span className="submenu-opcion">{o.nombre}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
    </details>
    </>
  );
}

/** Los efectos que ofrece un diseño (más «Automático» y «Sin efecto»). Sin lista en la ficha: todos. */
export function efectosDe(diseno: { efectos?: readonly { id: string }[] } | undefined): typeof EFECTOS {
  const ids = diseno?.efectos?.map((e) => e.id);
  return ids ? EFECTOS.filter((e) => e.id === "auto" || e.id === "ninguno" || ids.includes(e.id)) : EFECTOS;
}

/** Tarjeta plegable «Letras con efecto»: la usan el carrusel y el póster. */
export function LetrasConEfecto({
  efecto = "auto",
  opciones = EFECTOS,
  ayuda,
  onCambiar,
  onVer,
  nombre = "efecto",
  titulo,
  children,
  abierta = false,
}: {
  abierta?: boolean; // RV3j: a la vista, sin plegar
  titulo?: string | undefined; // con el Reel ya armado: «Letras del Reel»
  children?: ReactNode; // R2: debajo de las letras (en el Reel, dónde va el efecto)
  nombre?: string; // grupo de radios: el del Reel convive con el de la pieza en el mismo formulario
  efecto?: Pedido["efecto"];
  opciones?: typeof EFECTOS;
  ayuda: string;
  onCambiar: (p: Partial<Pedido>) => void;
  onVer?: () => void;
}) {
  const Caja = abierta ? "div" : "details";
  const Cabecera = abierta ? "p" : "summary";
  return (
    <Caja className={abierta ? "letras-abiertas" : "mas-opciones"}>
      <Cabecera className={abierta ? "paso-titulo" : undefined}>
        <span className={abierta ? undefined : "mas-opciones-titulo"}>
          {titulo ?? <>Letras con efecto <span className="paso-opcional">(opcional)</span></>}
        </span>
        {!abierta && <span className="mas-opciones-resumen">{opciones.find((e) => e.id === efecto)?.nombre ?? resumenEfecto(efecto)}</span>}
      </Cabecera>
      <div className="submenu-plantilla" role="group" aria-label={titulo ?? "Letras con efecto"}>
        <div className="submenu-fila">
          <p className="submenu-ayuda">{ayuda}</p>
          <div className="segmentos">
            {opciones.map((e) => (
              <label key={e.id} className={efecto === e.id ? "segmento segmento-activo" : "segmento"}>
                <input
                  type="radio"
                  name={nombre}
                  checked={efecto === e.id}
                  onChange={() => {
                    onCambiar({ efecto: e.id });
                    onVer?.();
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
        {children}
      </div>
    </Caja>
  );
}
