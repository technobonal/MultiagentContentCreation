/**
 * Más opciones del carrusel: tamaño de letra, letras con efecto y mascota. Valen con cualquier plantilla, también con
 * «Automática». Tocar algo lo muestra en la vista previa.
 *
 * TL1 (2026-12-27): «Slides extra» pedía entender cómo está armado un carrusel. Quedó la cifra gigante, como casilla;
 * los otros moldes (comparación, lista, carta) siguen en el código y en los carruseles viejos, pero ya no se ofrecen.
 */
import type { ReactNode } from "react";
import type { EfectoTexto, Molde, TamanoLetra } from "../timeline/types.ts";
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

/** TL1 · Los tres tamaños. Cada «Aa» se dibuja a su tamaño (CSS), así se entiende sin leer. */
export const TAMANOS: readonly { id: TamanoLetra; nombre: string; ayuda: string }[] = [
  { id: "pequena", nombre: "Pequeña", ayuda: "Elegante: invita a leer" },
  { id: "mediana", nombre: "Mediana", ayuda: "Clara: sirve para todo" },
  { id: "grande", nombre: "Grande", ayuda: "Impacto: frena el scroll" },
];

/** Lo que se ve con la tarjeta plegada: «Grande + cifra gigante». */
export const resumenTamano = (tamano: TamanoLetra = "mediana", cifra = true) =>
  `${TAMANOS.find((t) => t.id === tamano)?.nombre ?? "Mediana"}${cifra ? " + cifra gigante" : ""}`;

const OPCIONES_MASCOTA = [
  { valor: true, nombre: "Con Kira" },
  { valor: false, nombre: "Sin mascota" },
] as const;

/** Lo que se ve con la tarjeta plegada: el nombre del efecto elegido. */
export const resumenEfecto = (efecto: Pedido["efecto"] = "auto") => EFECTOS.find((e) => e.id === efecto)?.nombre ?? "Automático";

export function SlidesEspeciales({
  tamanoLetra = "mediana",
  cifra = true,
  efecto = "auto",
  mascota = true,
  onCambiar,
  onVer,
}: {
  tamanoLetra?: TamanoLetra | undefined;
  /** «Destacar una cifra en gigante». */
  cifra?: boolean;
  efecto?: Pedido["efecto"];
  /** Kira en cada slide (sin valor, sí). */
  mascota?: boolean;
  onCambiar: (p: Partial<Pedido>) => void;
  /** Muestra un slide especial (o la portada, con null) en la vista previa. */
  onVer: (molde: Molde | null) => void;
}) {
  return (
    <>
    {/* TL1 (pedido de Frank): en vez de «Slides extra», lo que cualquiera entiende: de qué tamaño van las letras. */}
    <details className="mas-opciones" open>
      <summary>
        <span className="mas-opciones-titulo">
          Tamaño de letra <span className="paso-opcional">(opcional)</span>
        </span>
        <span className="mas-opciones-resumen">{resumenTamano(tamanoLetra, cifra)}</span>
      </summary>
      <div className="submenu-plantilla">
        <div className="tamanos-letra" role="radiogroup" aria-label="Tamaño de letra">
          {TAMANOS.map((t) => (
            <label key={t.id} className={tamanoLetra === t.id ? "tamano-letra segmento segmento-activo" : "tamano-letra segmento"}>
              <input
                type="radio"
                name="tamano-letra"
                checked={tamanoLetra === t.id}
                onChange={() => {
                  onCambiar({ tamanoLetra: t.id });
                  onVer(null);
                }}
              />
              <span className={`tamano-letra-muestra tamano-letra-muestra--${t.id}`} aria-hidden="true">Aa</span>
              <span className="tamano-letra-nombre">{t.nombre}</span>
              <span className="tamano-letra-ayuda">{t.ayuda}</span>
            </label>
          ))}
        </div>
        <label className={cifra ? "cifra-gigante segmento segmento-activo" : "cifra-gigante segmento"}>
          <input
            type="checkbox"
            checked={cifra}
            onChange={() => {
              onCambiar({ moldes: cifra ? [] : ["dato"] });
              onVer(cifra ? null : "dato");
            }}
          />
          <span className="casilla" aria-hidden="true">{cifra ? "✓" : ""}</span>
          <span className="molde-icono" aria-hidden="true">15</span>
          <span>
            Destacar una cifra en gigante
            <span className="cifra-gigante-ayuda">El dato que todos guardan y comparten. Sale si tu documento trae una cifra.</span>
          </span>
        </label>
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
