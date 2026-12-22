/**
 * usePlantilla.ts — La plantilla SVG que corresponde al run: la que dice el evento `plantilla_elegida` y, mientras no
 * llega, la plantilla por defecto. Si la pedida no se puede cargar, se informa el error en vez de dibujar con otra.
 */
import { useEffect, useMemo, useState } from "react";
import type { PayloadPlantillaElegida } from "../timeline/types.ts";
import { aplicarEfecto } from "./efectos.ts";
import { ponerMascota } from "./mascota.ts";
import { POSES_KIRA } from "./mascota/poses.ts";
import { aplicarMoldes } from "./moldes.ts";
import { aplicarComposicion, aplicarVariante, crearCargadorDePlantillas, ID_PLANTILLA_POR_DEFECTO } from "./cargarPlantilla.ts";

/** Lo que el run eligió para su plantilla (evento `plantilla_elegida`) y cambia el dibujo. */
export type EleccionPlantilla = Pick<PayloadPlantillaElegida, "composicion" | "moldes" | "efecto"> & {
  readonly reemplazos?: Readonly<Record<string, string>>;
  /** Kira en cada slide (sobre la barra de progreso). Sin valor: sí. */
  readonly mascota?: boolean;
};

const SIN_ELECCION: EleccionPlantilla = {};

const cargador = crearCargadorDePlantillas();

/** La elección que trae el evento, en la forma que pide `usePlantilla`. */
export const eleccionDelRun = (p: PayloadPlantillaElegida | null): EleccionPlantilla =>
  p
    ? { composicion: p.composicion, moldes: p.moldes, efecto: p.efecto, reemplazos: p.variante?.reemplazos, mascota: p.mascota !== false }
    : SIN_ELECCION;

// Kira va después de los moldes: su pose depende del molde que quedó en cada slide.
const conMascota = (svg: string, mascota: boolean) => (mascota ? ponerMascota(svg, POSES_KIRA) : svg);

export interface PlantillaCargada {
  /** Texto del SVG; null mientras se carga la primera o si falló. */
  readonly svg: string | null;
  readonly error: string | null;
}

export function usePlantilla(
  plantillaId: string | undefined,
  eleccion: EleccionPlantilla = SIN_ELECCION,
  cargar: (id: string) => Promise<string> = cargador,
): PlantillaCargada {
  const id = plantillaId ?? ID_PLANTILLA_POR_DEFECTO;
  const [carga, setCarga] = useState<{ id: string; svg: string | null; error: string | null }>({ id, svg: null, error: null });

  useEffect(() => {
    let cancelado = false;
    cargar(id).then(
      (svg) => {
        if (!cancelado) setCarga({ id, svg, error: null });
      },
      (e: unknown) => {
        if (!cancelado) setCarga({ id, svg: null, error: e instanceof Error ? e.message : String(e) });
      },
    );
    return () => {
      cancelado = true;
    };
  }, [id, cargar]);

  // Mientras llega la plantilla nueva se sigue mostrando la anterior (evita un parpadeo); un error ajeno no se arrastra.
  // Colores, composición, moldes y efecto del run solo valen para SU plantilla: no se aplican a la anterior mientras llega la nueva.
  const { composicion, moldes, efecto, reemplazos, mascota = true } = carga.id === id ? eleccion : SIN_ELECCION;
  const svg = useMemo(
    () =>
      carga.svg === null
        ? null
        : aplicarVariante(aplicarEfecto(conMascota(aplicarMoldes(aplicarComposicion(carga.svg, composicion), moldes), mascota), efecto), reemplazos),
    [carga.svg, composicion, moldes, efecto, reemplazos, mascota],
  );
  return { svg, error: carga.id === id ? carga.error : null };
}
