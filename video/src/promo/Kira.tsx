// Kira animada para el video promocional: entra con un salto, respira, y baila cambiando de pose al ritmo.
// Todo sale del cuadro actual (sin estado), así el render es determinista.
import React from "react";
import { Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

export type PoseKira = "lupa" | "piensa" | "sorpresa" | "duda" | "lista" | "senala" | "sello";

/** Cuadros por pulso: el tempo de la pista «happy-dance» (117,5 pulsos por minuto) a 30 cuadros por segundo. */
export const PULSO = (30 * 60) / 117.5;

type Props = {
  readonly poses: readonly PoseKira[]; // una pose se queda quieta; varias se turnan en cada pulso
  readonly x: number;
  readonly y: number;
  readonly alto: number;
  readonly desde?: number; // cuadro de entrada (el salto)
  readonly baila?: boolean; // rebote fuerte con estirar y aplastar en cada pulso
  readonly espejo?: boolean;
  readonly origen?: number; // cuadro global donde empieza la escena: alinea el baile con los golpes de la música
};

export const Kira: React.FC<Props> = ({ poses, x, y, alto, desde = 0, baila = false, espejo = false, origen = 0 }) => {
  const cuadro = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = cuadro - desde;
  if (t < 0) return null;

  // Entrada: cae desde arriba y rebota.
  const entrada = spring({ frame: t, fps, config: { damping: 9, stiffness: 120, mass: 0.8 } });
  const caida = interpolate(entrada, [0, 1], [-900, 0]);

  // Fase dentro del pulso (0..1) para el baile; respiración suave si no baila.
  const g = cuadro + origen; // cuadro global: los golpes caen en múltiplos de PULSO
  const fase = (g % PULSO) / PULSO;
  const golpe = Math.sin(fase * Math.PI); // 0 → 1 → 0 en cada pulso
  const salto = baila ? -golpe * 70 : Math.sin(t / 14) * 8;
  // Estirar y aplastar: al tocar el piso se aplasta, en el aire se estira (volumen constante a ojo).
  const aplaste = baila ? 1 + (golpe - 0.5) * 0.16 : 1 + Math.sin(t / 14) * 0.02;
  const giro = baila ? Math.sin((g / PULSO) * Math.PI) * 9 : Math.sin(t / 22) * 2;
  const pulsoActual = Math.floor(g / PULSO);
  const pose = poses[pulsoActual % poses.length];

  return (
    <div
      style={{
        position: "absolute",
        left: x,
        top: y,
        height: alto,
        transform: `translate(-50%, 0) translateY(${caida + salto}px) rotate(${giro}deg) scale(${(espejo ? -1 : 1) / aplaste}, ${aplaste})`,
        transformOrigin: "50% 100%",
      }}
    >
      {/* Halo violeta detrás: degradado (barato) en vez de drop-shadow sobre la imagen en cada cuadro. */}
      <div style={{ position: "absolute", inset: "-12%", background: "radial-gradient(closest-side, rgba(139,92,246,.4), rgba(139,92,246,0))" }} />
      <Img src={staticFile(`plantillas/mascota/kira_${pose}.webp`)} style={{ height: alto, display: "block", position: "relative" }} />
      {/* Sombra en el piso: se achica cuando Kira está en el aire. */}
      <div
        style={{
          position: "absolute",
          left: "15%",
          right: "15%",
          bottom: -18,
          height: 26,
          borderRadius: "50%",
          background: "radial-gradient(closest-side, rgba(10,13,24,.6), rgba(10,13,24,0))",
          transform: `scaleX(${1 - (baila ? golpe * 0.35 : 0)})`,
        }}
      />
    </div>
  );
};
