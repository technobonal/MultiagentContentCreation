/**
 * DirectorArmando.tsx — RV4 · El Director arma el Reel con el diseño que eligió la persona, a la vista: cada escena entra
 * con su animación real apenas él la escribe, con el sello de su cita. Se carga aparte (Remotion pesa).
 */
import type { Estado } from "../timeline/types.ts";
import { accionEnMesa } from "./director.ts";
import { MesaArmado, TiraArmado } from "./MesaArmado.tsx";
import { citaDeEscena, escenasVerificadas, tituloDelSello } from "./reelEnVivo.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";

export default function DirectorArmando({ estado, video }: { estado: Estado; video: EstudioVideo }) {
  const { armando, director } = video;
  if (!armando) return null;
  const n = armando.escenas.length;
  return (
    <div className="escenario-video">
      <MesaArmado
        armando={armando}
        accion={accionEnMesa(director)}
        cerrando={director.cerrando}
        musica={director.musica}
        sello={n > 0 && !director.musica ? citaDeEscena(estado, n, armando.escenas[n - 1]?.texto) : null}
        tituloSello={tituloDelSello(estado)}
      />
      <TiraArmado armando={armando} cerrando={director.cerrando} verificadas={escenasVerificadas(estado, n, armando)} />
    </div>
  );
}
