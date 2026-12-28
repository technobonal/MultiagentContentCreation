/** La portada de una pieza de «Mis piezas» mientras llega el resto. Entra con un respiro: si abre enseguida, no parpadea. */
import { fotoDePortada, type Portada } from "./portada.ts";
import { PortadaPieza } from "./PortadaPieza.tsx";

export function AbriendoPieza({ portada }: { portada: Portada }) {
  const runId = portada.eventos[0]?.run_id;
  const foto = portada.pieza === "reel" && runId ? fotoDePortada(runId, portada) : null;
  return (
    <div className="abriendo-pieza" role="status">
      <span className="pieza-portada" aria-hidden="true">
        {portada.pieza === "reel" && <span className="pieza-sin-dibujo pieza-reel">{foto && <img className="pieza-foto" src={foto} alt="" />}</span>}
        <PortadaPieza portada={portada} />
      </span>
      <p>Abriendo tu pieza…</p>
    </div>
  );
}
