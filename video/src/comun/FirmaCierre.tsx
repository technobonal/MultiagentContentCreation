// E4-3 · El logo y el @usuario de la persona en la última escena del Reel, iguales en todos los estilos: arriba, sobre
// el nombre gigante de su marca. La placa oscura los hace legibles en cualquier fondo. «Subtítulos» no la usa: ya
// tiene su cabecera de perfil y su etiqueta con el @usuario.
import { Img, spring, useCurrentFrame, useVideoConfig } from "remotion";
import type { Guion } from "../guion";
import { INTER } from "./fuentes";
import { tamanoQueEntra } from "./texto";

const LADO = 104;
const ARRIBA = 160; // debajo de lo que tapa Instagram y encima del nombre gigante en todos los estilos

export const FirmaCierre: React.FC<{ guion: Guion }> = ({ guion: { firma, estilo } }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (!firma || estilo === "subtitulos" || !(firma.logo || firma.usuario)) return null;
  const entra = spring({ frame: frame - 8, fps, config: { damping: 13, mass: 0.6 } });
  const usuario = firma.usuario ? `@${firma.usuario}` : null;
  // Ácido compone a la izquierda (a la derecha gira su estrella); los demás, al centro.
  const aLaIzquierda = estilo === "acido";
  return (
    <div style={{ position: "absolute", top: ARRIBA, left: 80, right: 80, display: "flex", justifyContent: aLaIzquierda ? "flex-start" : "center" }}>
      <div style={{
        display: "flex", alignItems: "center", gap: 22, borderRadius: 999, opacity: Math.min(1, entra * 1.5), transform: `scale(${0.7 + 0.3 * entra})`,
        ...(usuario ? { background: "rgba(10,13,24,0.86)", padding: firma.logo ? "10px 40px 10px 10px" : "24px 40px" } : {}),
      }}>
        {firma.logo ? <Img src={firma.logo.src} alt={firma.logo.alt} style={{ width: LADO, height: LADO, borderRadius: "50%" }} /> : null}
        {usuario ? (
          <span style={{ fontFamily: INTER, fontWeight: 800, letterSpacing: "-0.01em", lineHeight: 1.2, color: "#FFFFFF", whiteSpace: "nowrap", fontSize: tamanoQueEntra(usuario, { ancho: 640, alto: 100, max: 46, min: 30 }) }}>
            {usuario}
          </span>
        ) : null}
      </div>
    </div>
  );
};
