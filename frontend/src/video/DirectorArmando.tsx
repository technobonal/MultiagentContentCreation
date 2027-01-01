/**
 * DirectorArmando.tsx — RV4 · El Director arma el Reel con el diseño que eligió la persona, a la vista: cada escena entra
 * con su animación real apenas él la escribe, con el sello de su cita. Se carga aparte (Remotion pesa).
 * DR1: la vista grande del diseño viaja desde donde estaba hasta el centro y se vuelve la mesa: es el mismo Reel, que
 * ahora se construye. Con «reducir movimiento», aparece directo.
 */
import { useLayoutEffect, useRef } from "react";
import type { Guion } from "@video/guion";
import type { Estado } from "../timeline/types.ts";
import { accionEnMesa } from "./director.ts";
import { MesaArmado, TiraArmado } from "./MesaArmado.tsx";
import { citaDeEscena, escenasVerificadas, tituloDelSello } from "./reelEnVivo.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import VistaDiseno from "./VistaDiseno.tsx";

export interface Despegue {
  readonly caja: DOMRect; // dónde estaba la vista grande
  readonly guion: Guion | null;
}

/** El movimiento que lleva `hasta` desde `desde`: la misma caja, corrida y achicada. */
export const viaje = (desde: DOMRect, hasta: DOMRect): string =>
  `translate(${desde.left - hasta.left}px, ${desde.top - hasta.top}px) scale(${desde.width / hasta.width}, ${desde.height / hasta.height})`;

export default function DirectorArmando({ estado, video, despegue = null }: { estado: Estado; video: EstudioVideo; despegue?: Despegue | null }) {
  const { armando, director } = video;
  const raiz = useRef<HTMLDivElement>(null);
  const hay = armando !== null;
  useLayoutEffect(() => {
    const mesa = raiz.current?.querySelector<HTMLElement>(".mesa-armado");
    if (!mesa || !despegue || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    raiz.current!.closest(".reel-a-pedido")?.scrollIntoView({ block: "start" }); // primero el lugar final, después el viaje
    const hasta = mesa.getBoundingClientRect();
    if (hasta.width === 0) return;
    const a = mesa.animate(
      [{ transformOrigin: "0 0", transform: viaje(despegue.caja, hasta) }, { transformOrigin: "0 0", transform: "none" }],
      { duration: 650, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
    return () => a.cancel();
  }, [hay, despegue]);
  if (!armando) return null;
  const n = armando.escenas.length;
  return (
    <div className="escenario-video" ref={raiz}>
      <MesaArmado
        armando={armando}
        accion={accionEnMesa(director)}
        cerrando={director.cerrando}
        musica={director.musica}
        sello={n > 0 && !director.musica ? citaDeEscena(estado, n, armando.escenas[n - 1]?.texto) : null}
        tituloSello={tituloDelSello(estado)}
        encima={despegue?.guion && <div className="mesa-despegue" aria-hidden="true"><VistaDiseno guion={despegue.guion} quieto /></div>}
      />
      <TiraArmado armando={armando} cerrando={director.cerrando} verificadas={escenasVerificadas(estado, n, armando)} />
    </div>
  );
}
