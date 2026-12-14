/**
 * MesaArmado.tsx — VL2a · El video armándose en vivo mientras el Director trabaja (como el lienzo del carrusel).
 *
 * Ocupa el lugar del reproductor: cada escena que llega del Director entra con SU animación real (se reproduce sola,
 * con los mismos componentes del video final), y debajo la tira se llena con una miniatura por escena más un hueco
 * que late esperando la siguiente. Antes de la primera escena, el lienzo vacío con su grilla.
 * Accesible: una región aria-live anuncia «Escena N lista: tipo».
 */
import { Player, Thumbnail } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS, type Escena, type Guion } from "@video/guion";
import { Video } from "@video/Video";

const NOMBRE_TIPO: Record<Escena["tipo"], string> = { portada: "Portada", frase: "Frase", dato: "Dato", cierre: "Cierre" };
// Cuadro de la miniatura: la escena ya entró (las escenas duran 2 s o más).
const CUADRO_MINIATURA = 45;

const soloEscena = (guion: Guion, escena: Escena): Guion => ({ ...guion, escenas: [escena] });

export function MesaArmado({ armando }: { armando: Guion }) {
  const { escenas } = armando;
  const n = escenas.length;
  const ultima = escenas[n - 1];
  return (
    <div className="mesa-armado reproductor-video">
      {ultima ? (
        <Player
          // Cada escena nueva (o cambiada por un reintento) vuelve a entrar desde el cuadro 0.
          key={`${n}-${ultima.texto}`}
          component={Video}
          inputProps={{ guion: soloEscena(armando, ultima) }}
          compositionWidth={ANCHO}
          compositionHeight={ALTO}
          durationInFrames={duracionTotal(soloEscena(armando, ultima))}
          fps={FPS}
          autoPlay
          acknowledgeRemotionLicense
          style={{ width: "100%", height: "100%" }}
        />
      ) : (
        <div className="mesa-vacia" aria-hidden="true" />
      )}
      <p className="mesa-etiqueta" aria-live="polite">
        {ultima ? `Escena ${n} lista: ${NOMBRE_TIPO[ultima.tipo]}` : "El Director está pensando el guion…"}
      </p>
    </div>
  );
}

export function TiraArmado({ armando }: { armando: Guion }) {
  return (
    <ol className="tira-armado" aria-label="Escenas armadas">
      {armando.escenas.map((escena, i) => (
        <li key={`${i}-${escena.texto}`} className="escena-armada">
          <span className="escena-armada-miniatura">
            <Thumbnail
              component={Video}
              inputProps={{ guion: soloEscena(armando, escena) }}
              compositionWidth={ANCHO}
              compositionHeight={ALTO}
              durationInFrames={duracionTotal(soloEscena(armando, escena))}
              fps={FPS}
              frameToDisplay={CUADRO_MINIATURA}
              style={{ width: "100%", height: "100%" }}
            />
          </span>
          <span className="escena-armada-texto">
            {i + 1} · {NOMBRE_TIPO[escena.tipo]}
          </span>
        </li>
      ))}
      <li className="escena-hueco" aria-hidden="true">
        <span className="escena-armada-miniatura" />
      </li>
    </ol>
  );
}
