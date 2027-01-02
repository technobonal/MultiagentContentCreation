/**
 * SD1f-2 · Vista previa en vivo: la plantilla real (con la paleta y la forma elegidas) y texto de ejemplo.
 *
 * Cambia al instante con la plantilla, los colores, la forma, el idioma y el crédito. ‹ › y los puntos recorren las
 * páginas. Genérica: el marco toma la proporción del SVG y las páginas que tenga (carrusel 6 en 4:5; póster 1).
 * La etiqueta «texto de ejemplo» es obligatoria: vendemos fidelidad, la vista previa no puede parecer contenido.
 * En celular arranca plegada (el formulario ya es largo); en escritorio siempre se ve.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { vestirPeluche } from "../lienzo/peluche.ts";
import { COMPOSICION_POR_DEFECTO } from "../lienzo/cargarPlantilla.ts";
import { usePlantilla } from "../lienzo/usePlantilla.ts";
import { aplicarTamanoLetra } from "../lienzo/tamanoLetra.ts";
import type { EfectoTexto, Molde, MoldeDeSlide, TamanoLetra } from "../timeline/types.ts";
import type { Idioma, Pedido, Plantilla } from "./api.ts";
import { MOLDES } from "./SlidesEspeciales.tsx";
import { nombreRol, paginasDe, prepararPagina } from "./vistaPrevia.ts";

// Dónde se muestra un slide especial (el agente lo pone en el 3 o el 4).
const PAGINA_MOLDE = 3;
// Con «Automático» se sortea en cada run: se muestra el primero de la lista.
const EFECTO_DE_MUESTRA: EfectoTexto = "marcador";

const SIN_FOTOS: (string | null)[] = [];

interface Props {
  plantilla: Plantilla | undefined; // undefined = «Automática» o, en el póster, tipo sin elegir
  tipo?: string | undefined; // qué se publica («Promoción»): va junto a «Vista previa»
  sinElegir?: string; // qué decir mientras no hay plantilla
  variante: string;
  composicion: string;
  idioma: Idioma;
  atribucion: string;
  licencia: string;
  efecto?: Pedido["efecto"]; // sin valor: la plantilla no lleva efectos (póster)
  mascota?: boolean; // Kira en cada slide; sin valor, sí
  tamanoLetra?: TamanoLetra | undefined; // sin valor, mediana
  /** Lo último que la persona pidió ver: un slide especial o la portada (null). `vez` cambia en cada pedido. */
  ver?: { molde: Molde | null; vez: number };
  fotos?: (string | null)[]; // SD1f-6: URL de tu foto en cada hueco, en orden de la plantilla (null = sin foto tuya)
}

export function VistaPrevia({ plantilla, tipo, sinElegir = "Elegimos el diseño según tu documento. Toca uno para verlo aquí.", variante, composicion, idioma, atribucion, licencia, efecto = "ninguno", mascota = true, tamanoLetra = "mediana", ver, fotos = SIN_FOTOS }: Props) {
  const [pagina, setPagina] = useState(1);
  const [abiertaMovil, setAbiertaMovil] = useState(true); // UF5: a la vista también en el celular; se puede plegar
  const reemplazos = plantilla?.variantes?.find((v) => v.id === variante)?.reemplazos;
  const forma = composicion === "auto" ? COMPOSICION_POR_DEFECTO : composicion;
  // Sin plantilla elegida se carga igual la de por defecto (el hook la necesita), pero no se muestra.
  const molde = ver?.molde ?? null;
  const eleccion = useMemo(() => {
    const moldes: MoldeDeSlide[] = molde ? [{ slide: PAGINA_MOLDE, molde }] : [];
    const deLetra = efecto === "auto" ? EFECTO_DE_MUESTRA : efecto === "ninguno" ? undefined : efecto;
    return { reemplazos, composicion: forma, moldes, efecto: plantilla?.efectos?.length ? deLetra : undefined, mascota };
  }, [reemplazos, forma, molde, efecto, plantilla, mascota]);
  const { svg, error } = usePlantilla(plantilla?.id, eleccion);
  useEffect(() => {
    if (ver) setPagina(ver.molde ? PAGINA_MOLDE : 1);
  }, [ver]);

  const paginas = useMemo(() => (svg ? paginasDe(svg) : []), [svg]);
  const total = paginas.length;
  const actual = Math.min(pagina, Math.max(total, 1));
  const html = useMemo(
    () => (svg && plantilla ? prepararPagina(svg, actual, idioma, { atribucion, licencia }, fotos, molde && actual === PAGINA_MOLDE ? molde : undefined, tamanoLetra) : null),
    [svg, plantilla, actual, idioma, atribucion, licencia, fotos, molde, tamanoLetra],
  );
  // El Peluche se ve con sus hebras también acá (pedido de Frank): se dibujan cuando la letra redonda ya cargó.
  const lamina = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    const cont = lamina.current;
    const peluche = html?.includes("efecto-peluche") ?? false;
    if (!cont || !html || (!peluche && tamanoLetra === "mediana")) return;
    let vigente = true;
    const vestir = () => {
      const slide = cont.querySelector("g.slide.activo");
      if (!vigente || !slide) return;
      aplicarTamanoLetra(cont, slide, actual, tamanoLetra); // TL1: el mismo ajuste que usa el carrusel de verdad
      if (peluche) vestirPeluche(slide);
    };
    // Se mide con la letra ya cargada: con la de reemplazo, las líneas serían otras.
    const letra = getComputedStyle(cont.querySelector('g.slide.activo [data-campo="{{titulo}}"] div') ?? cont).fontFamily;
    if ("fonts" in document) void document.fonts.load(`700 100px ${peluche ? '"Fredoka"' : letra}`).then(vestir, vestir);
    else vestir();
    return () => {
      vigente = false;
    };
  }, [html, actual, tamanoLetra]);
  const proporcion = useMemo(() => {
    const vb = svg ? /viewBox="[\d.]+ [\d.]+ ([\d.]+) ([\d.]+)"/.exec(svg) : null;
    return vb ? `${vb[1]} / ${vb[2]}` : "4 / 5";
  }, [svg]);
  const rol =
    (actual === PAGINA_MOLDE && MOLDES.find((m) => m.id === molde)?.nombre) ||
    nombreRol(paginas.find((p) => p.numero === actual)?.rol ?? "");

  return (
    <div className={abiertaMovil ? "vista-previa vista-previa-abierta" : "vista-previa"}>
      <button
        type="button"
        className="boton boton--sutil boton--chico vista-previa-alternar"
        aria-expanded={abiertaMovil}
        onClick={() => setAbiertaMovil((v) => !v)}
      >
        Vista previa
        <span aria-hidden="true" className={abiertaMovil ? "flecha-retraer flecha-abierta" : "flecha-retraer"}>
          ▾
        </span>
      </button>
      <div className="vista-previa-cuerpo">
        <span className="vista-previa-titulo" aria-hidden="true">
          {tipo ? `Vista previa · ${tipo}` : "Vista previa"}
        </span>
        <div className={plantilla ? "vista-previa-marco" : "vista-previa-marco vista-previa-sin-elegir"} style={{ aspectRatio: proporcion }}>
          {!plantilla ? (
            <p className="vista-previa-aviso">
              <span aria-hidden="true">✦</span>
              {sinElegir}
            </p>
          ) : error ? (
            <p className="vista-previa-aviso">No se pudo cargar la vista previa.</p>
          ) : html === null ? (
            <p className="vista-previa-aviso">Cargando…</p>
          ) : (
            <div
              key={tamanoLetra /* otro tamaño parte siempre del dibujo original */}
              ref={lamina}
              className="plantilla-svg vista-previa-svg"
              role="img"
              aria-label={`Vista previa: ${rol}, página ${actual} de ${total}, con texto de ejemplo`}
              // SVG propio del catálogo (templates/), con el texto de ejemplo ya escapado.
              dangerouslySetInnerHTML={{ __html: html }}
            />
          )}
        </div>
        {plantilla && total > 1 && (
          <div className="vista-previa-nav">
            <button
              type="button"
              className="vista-previa-flecha"
              aria-label="Página anterior"
              disabled={actual <= 1}
              onClick={() => setPagina(actual - 1)}
            >
              ‹
            </button>
            <span className="vista-previa-puntos">
              {paginas.map((p) => (
                <button
                  key={p.numero}
                  type="button"
                  className={p.numero === actual ? "vista-previa-punto activo" : "vista-previa-punto"}
                  aria-label={`Ir a la página ${p.numero}: ${nombreRol(p.rol)}`}
                  aria-current={p.numero === actual ? "true" : undefined}
                  onClick={() => setPagina(p.numero)}
                />
              ))}
            </span>
            <button
              type="button"
              className="vista-previa-flecha"
              aria-label="Página siguiente"
              disabled={actual >= total}
              onClick={() => setPagina(actual + 1)}
            >
              ›
            </button>
          </div>
        )}
        {plantilla && total > 0 && (
          <p className="vista-previa-pie">
            {rol} · {actual}/{total} · <em>texto de ejemplo</em>
          </p>
        )}
      </div>
    </div>
  );
}
