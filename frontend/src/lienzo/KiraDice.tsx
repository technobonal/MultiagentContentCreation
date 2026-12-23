/**
 * KiraDice.tsx — Kira en la columna del equipo: su pose y una línea según el momento del run (`kiraVoz.ts`).
 * `aria-live="polite"`: un lector de pantalla la anuncia sin interrumpir. Calla si no tiene nada que decir.
 */
import type { Estado } from "../timeline/types.ts";
import type { IdiomaFase } from "./fase.ts";
import { vozDeKira } from "./kiraVoz.ts";
import { POSES_KIRA } from "./mascota/poses.ts";

export function KiraDice({ estado, idioma }: { estado: Estado; idioma: IdiomaFase }) {
  const voz = vozDeKira(estado, idioma);
  if (voz === null) return null;
  return (
    <div className="kira-dice" aria-live="polite">
      <img className="kira-dice-pose" src={POSES_KIRA[voz.pose].href} alt="" data-pose={voz.pose} />
      {/* key: al cambiar la frase, la burbuja vuelve a entrar con su animación. */}
      <p key={voz.texto} className="kira-dice-burbuja">
        <span className="kira-dice-nombre">Kira</span>
        {voz.texto}
      </p>
    </div>
  );
}
