/**
 * useRotulo.ts — Lo que dice arriba del lienzo: qué pieza es y para qué («Póster · Promoción», «Carrusel · Tips y datos»).
 * El tipo viaja en `run_iniciada`; las piezas de antes no lo traen: se lee una vez de su portada, que lo saca del pedido.
 */
import { useEffect, useState } from "react";
import { piezaVisible } from "../lienzo/fase.ts";
import type { Estado } from "../timeline/types.ts";
import { pedirPortada, portadaVista } from "./portada.ts";
import { rotuloPieza, type Publicacion } from "./publicacion.ts";

const NOMBRES = { carrusel: "Carrusel", poster: "Póster", reel: "Reel" } as const;

export function useRotulo(runId: string | undefined, estado: Estado): string {
  const pieza = piezaVisible(estado);
  const delRun = estado.run?.publicacion;
  const buscar = runId !== undefined && pieza !== "poster" && estado.final !== null && delRun === undefined;
  const [hallada, setHallada] = useState<{ runId: string; tipo: Publicacion | null } | null>(null);
  useEffect(() => {
    if (!buscar) return;
    let vivo = true;
    const vista = portadaVista(runId);
    void (vista ? Promise.resolve(vista) : pedirPortada(runId)).then((p) => vivo && setHallada({ runId, tipo: p?.publicacion ?? null }));
    return () => {
      vivo = false;
    };
  }, [runId, buscar]);
  return rotuloPieza(NOMBRES[pieza], {
    publicacion: delRun ?? (hallada?.runId === runId ? hallada?.tipo : null),
    plantilla: pieza === "poster" ? estado.plantilla?.plantilla_id : null,
  });
}
