// Video promocional de Fidalia (9:16, 24 s): la plataforma de punta a punta, con Kira de guía y bailando al final.
// Escenas: 1 lema · 2 fuente y agentes · 3 carrusel en vivo · 4 cita y sello · 5 marca y llamado.
import React from "react";
import { AbsoluteFill, Audio, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { efectoPorId, pistaPorId } from "../sonido/biblioteca";
import { FREDOKA, INTER, MONO } from "../comun/fuentes";
import { Kira, PULSO } from "./Kira";

const TINTA = "#0A0D18";
const SUPERFICIE = "#121726";
const TEXTO = "#F4F6FB";
const TENUE = "#9AA3B5";
const AURORA = "linear-gradient(100deg, #FF4D9D, #8B5CF6 40%, #4C7DFF 70%, #22D3EE)";

export const ESCENAS = [120, 150, 180, 150, 120] as const;
export const DURACION_PROMO = ESCENAS.reduce((a, b) => a + b, 0);
const inicio = (i: number) => ESCENAS.slice(0, i).reduce((a, b) => a + b, 0);

/** Entra con un resorte a partir de `desde` (0 → 1). */
const useResorte = (desde = 0, damping = 12) => {
  const { fps } = useVideoConfig();
  return spring({ frame: useCurrentFrame() - desde, fps, config: { damping } });
};

/** Fundido de entrada y salida de cada escena. */
const Escena: React.FC<{ dur: number; children: React.ReactNode }> = ({ dur, children }) => {
  const c = useCurrentFrame();
  const o = interpolate(c, [0, 10, dur - 10, dur], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const s = interpolate(c, [0, 12], [1.06, 1], { extrapolateRight: "clamp" });
  return <AbsoluteFill style={{ opacity: o, transform: `scale(${s})` }}>{children}</AbsoluteFill>;
};

/** Fondo aurora: tinta con luces magenta, violeta y cian que flotan, y trama de puntos. */
const Fondo: React.FC = () => {
  const c = useCurrentFrame();
  const luz = (color: string, x: number, y: number, r: number, f: number) => (
    <div
      style={{
        position: "absolute",
        left: x - r * 0.25 + Math.sin(c / f) * 90,
        top: y - r * 0.25 + Math.cos(c / (f * 1.3)) * 70,
        width: r * 1.5,
        height: r * 1.5,
        borderRadius: "50%",
        // Caída suave en varios tramos: imita el desenfoque sin su costo.
        background: `radial-gradient(circle, ${color}cc 0%, ${color}80 18%, ${color}40 36%, ${color}18 52%, ${color}00 70%)`,
        opacity: 0.85,
      }}
    />
  );
  return (
    <AbsoluteFill style={{ background: TINTA, overflow: "hidden" }}>
      {luz("#FF4D9D", -200, -100, 760, 40)}
      {luz("#8B5CF6", 500, 700, 820, 52)}
      {luz("#22D3EE", -150, 1350, 700, 46)}
      <AbsoluteFill
        style={{ backgroundImage: "radial-gradient(rgba(244,246,251,.07) 2px, transparent 2px)", backgroundSize: "36px 36px" }}
      />
    </AbsoluteFill>
  );
};

/**
 * Letras con volumen (como «Inflado» del carrusel): una capa de atrás extruida con sombras apiladas y una de adelante
 * con el degradé aurora y un brillo arriba.
 */
const Volumen: React.FC<{ texto: string; tam: number; color?: string; style?: React.CSSProperties }> = ({ texto, tam, color, style }) => {
  // Menos capas = render más liviano: una sombra cada 2 px alcanza para el volumen.
  const prof = Math.round(tam * 0.07);
  const extrusion = Array.from({ length: Math.ceil(prof / 2) }, (_, i) => `0 ${Math.min(prof, (i + 1) * 2)}px 0 #3B1D6E`).join(",");
  const base: React.CSSProperties = { fontFamily: FREDOKA, fontWeight: 700, fontSize: tam, lineHeight: 1, letterSpacing: "0.01em", whiteSpace: "pre", textAlign: "center" };
  return (
    <div style={{ position: "relative", ...style }}>
      <div style={{ ...base, color: "#5B2BA8", textShadow: `${extrusion}, 0 ${prof + 14}px 18px rgba(10,13,24,.6)` }}>{texto}</div>
      <div
        style={{
          ...base,
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(180deg, rgba(255,255,255,.55), rgba(255,255,255,0) 45%), ${color ?? AURORA}`,
          WebkitBackgroundClip: "text",
          WebkitTextFillColor: "transparent",
        }}
      >
        {texto}
      </div>
    </div>
  );
};

const Leyenda: React.FC<{ texto: string; desde?: number; top?: number }> = ({ texto, desde = 6, top = 230 }) => {
  const r = useResorte(desde);
  return (
    <div style={{ position: "absolute", top, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: r, transform: `translateY(${(1 - r) * 40}px)` }}>
      <Volumen texto={texto} tam={96} />
    </div>
  );
};

// ── Escena 1: el lema ───────────────────────────────────────────
const Lema: React.FC = () => {
  const r1 = useResorte(18, 9);
  const r2 = useResorte(30, 9);
  const marca = useResorte(2);
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top: 180, width: "100%", textAlign: "center", fontFamily: INTER, fontWeight: 800, fontSize: 44, letterSpacing: "0.4em", color: TENUE, opacity: marca }}>
        FIDALIA
      </div>
      <div style={{ position: "absolute", top: 330, width: "100%", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
        <Volumen texto="Sin fuente," tam={150} style={{ transform: `scale(${r1})` }} />
        <Volumen texto="no cuenta." tam={150} style={{ transform: `scale(${r2}) rotate(${(1 - r2) * -8}deg)` }} />
      </div>
      <Kira poses={["lupa"]} x={540} y={900} alto={820} desde={0} />
    </AbsoluteFill>
  );
};

// ── Escena 2: la fuente y los cuatro agentes ────────────────────
const AGENTES = [
  { nombre: "Estratega", color: "#FF4D9D" },
  { nombre: "Redactor", color: "#8B5CF6" },
  { nombre: "Director de arte", color: "#4C7DFF" },
  { nombre: "Revisor", color: "#22D3EE" },
];

const Agentes: React.FC = () => {
  const c = useCurrentFrame();
  const doc = useResorte(10);
  return (
    <AbsoluteFill>
      <Leyenda texto={"Subís tu fuente"} />
      {/* Documento fuente */}
      <div
        style={{
          position: "absolute", left: 290, top: 420, width: 500, height: 380, borderRadius: 32, background: SUPERFICIE,
          border: "2px solid rgba(148,163,184,.15)", padding: 40, transform: `translateY(${(1 - doc) * 500}px) rotate(${(1 - doc) * 10 - 3}deg)`,
          boxShadow: "0 30px 80px rgba(10,13,24,.7)",
        }}
      >
        <div style={{ fontFamily: MONO, fontSize: 30, color: "#A78BFA", marginBottom: 26 }}>informe.pdf</div>
        {[0.95, 0.8, 0.9, 0.6, 0.85].map((w, i) => (
          <div key={i} style={{ height: 18, width: `${w * 100}%`, borderRadius: 9, marginBottom: 22, background: i === 2 ? AURORA : "rgba(154,163,181,.3)" }} />
        ))}
      </div>
      {/* Agentes que aparecen de a uno */}
      <div style={{ position: "absolute", top: 880, left: 90, right: 90, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 28 }}>
        {AGENTES.map((a, i) => {
          const r = spring({ frame: c - 34 - i * 12, fps: 30, config: { damping: 10 } });
          const activo = Math.floor((c - 80) / 14) % 4 === i && c > 80;
          return (
            <div
              key={a.nombre}
              style={{
                transform: `scale(${r})`, display: "flex", alignItems: "center", gap: 20, padding: "26px 30px", borderRadius: 999,
                background: SUPERFICIE, border: `3px solid ${activo ? a.color : "rgba(148,163,184,.15)"}`,
                boxShadow: activo ? `0 0 40px ${a.color}88` : "none", fontFamily: INTER, fontWeight: 700, fontSize: 38, color: TEXTO,
              }}
            >
              <div style={{ width: 26, height: 26, borderRadius: "50%", background: a.color, boxShadow: `0 0 18px ${a.color}` }} />
              {a.nombre}
            </div>
          );
        })}
      </div>
      <Kira poses={["piensa", "lista"]} x={540} y={1260} alto={560} desde={4} />
    </AbsoluteFill>
  );
};

// ── Escena 3: el carrusel se arma en vivo ───────────────────────
const SLIDES = ["Scrum", "3 roles", "Paso 1", "Paso 2", "Tip", "Guardalo"];

const Carrusel: React.FC = () => {
  const c = useCurrentFrame();
  const desliz = interpolate(c, [70, 170], [0, -760], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <AbsoluteFill>
      <Leyenda texto={"Tu carrusel,\nen vivo"} />
      <div style={{ position: "absolute", top: 560, left: 140, display: "flex", gap: 40, transform: `translateX(${desliz}px)` }}>
        {SLIDES.map((s, i) => {
          const r = spring({ frame: c - 14 - i * 9, fps: 30, config: { damping: 11 } });
          return (
            <div
              key={s}
              style={{
                width: 420, height: 525, flexShrink: 0, borderRadius: 34, background: `${SUPERFICIE}`, position: "relative", overflow: "hidden",
                border: "2px solid rgba(148,163,184,.18)", transform: `translateY(${(1 - r) * 700}px) rotate(${(1 - r) * 14}deg)`,
                boxShadow: "0 30px 70px rgba(10,13,24,.75)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
              }}
            >
              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: 8, background: AURORA }} />
              <div style={{ position: "absolute", top: -80, right: -80, width: 260, height: 260, borderRadius: "50%", background: "radial-gradient(circle, #8B5CF6 0%, #8B5CF600 70%)", opacity: 0.6 }} />
              <Volumen texto={s} tam={s.length > 5 ? 84 : 112} />
              {[0.8, 0.6].map((w, k) => (
                <div key={k} style={{ height: 14, width: `${w * 70}%`, borderRadius: 7, marginTop: 26 - k * 8, background: "rgba(154,163,181,.35)" }} />
              ))}
              <div style={{ position: "absolute", bottom: 26, fontFamily: MONO, fontSize: 22, color: TENUE }}>{i + 1}/6</div>
            </div>
          );
        })}
      </div>
      <Kira poses={["senala"]} x={540} y={1240} alto={600} desde={0} />
    </AbsoluteFill>
  );
};

// ── Escena 4: la cita literal y el sello ────────────────────────
const Sello: React.FC = () => {
  const c = useCurrentFrame();
  const tarjeta = useResorte(6);
  const subrayado = interpolate(c, [24, 60], [0, 100], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const golpe = spring({ frame: c - 66, fps: 30, config: { damping: 7, stiffness: 180 } });
  return (
    <AbsoluteFill>
      <Leyenda texto={"Cada dato,\ncon su cita"} />
      <div
        style={{
          position: "absolute", left: 100, right: 100, top: 560, padding: "48px 52px", borderRadius: 36, background: SUPERFICIE,
          border: "2px solid rgba(148,163,184,.15)", transform: `scale(${tarjeta})`, boxShadow: "0 30px 80px rgba(10,13,24,.7)",
        }}
      >
        <div style={{ fontFamily: MONO, fontSize: 28, color: "#A78BFA", marginBottom: 22 }}>Guía de Scrum · 2020</div>
        <div style={{ fontFamily: INTER, fontSize: 46, lineHeight: 1.35, color: TEXTO, fontWeight: 600 }}>
          «El Scrum Team consiste en{" "}
          <span style={{ backgroundImage: "linear-gradient(90deg, rgba(255,77,157,.55), rgba(34,211,238,.55))", backgroundSize: `${subrayado}% 100%`, backgroundRepeat: "no-repeat", borderRadius: 8, padding: "0 6px" }}>
            un Scrum Master, un Product Owner y Developers
          </span>
          .»
        </div>
      </div>
      {/* Sello que cae y golpea */}
      <div
        style={{
          position: "absolute", right: 90, top: 930, width: 300, height: 300, borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
          border: "10px solid #22D3EE", color: "#22D3EE", fontFamily: FREDOKA, fontWeight: 700, fontSize: 52, textAlign: "center", lineHeight: 1.05,
          background: "rgba(10,13,24,.6)", boxShadow: "0 0 60px rgba(34,211,238,.6), inset 0 0 40px rgba(34,211,238,.3)",
          opacity: c > 66 ? 1 : 0, transform: `scale(${interpolate(golpe, [0, 1], [2.6, 1])}) rotate(-14deg)`,
        }}
      >
        VERIFI-
        <br />
        CADO
      </div>
      <Kira poses={["sello", "sorpresa", "lista", "senala"]} x={330} y={1180} alto={620} desde={0} baila={c > 66} origen={inicio(3)} />
    </AbsoluteFill>
  );
};

// ── Escena 5: marca y llamado ───────────────────────────────────
const Cierre: React.FC = () => {
  const c = useCurrentFrame();
  const logo = useResorte(4, 8);
  const cta = useResorte(30, 10);
  const latido = 1 + Math.sin((((c + inicio(4)) % PULSO) / PULSO) * Math.PI) * 0.04;
  return (
    <AbsoluteFill>
      <div style={{ position: "absolute", top: 230, width: "100%", display: "flex", justifyContent: "center", transform: `scale(${logo * latido})` }}>
        <Volumen texto="Fidalia" tam={210} />
      </div>
      <div style={{ position: "absolute", top: 500, width: "100%", textAlign: "center", fontFamily: INTER, fontWeight: 600, fontSize: 46, color: "#C4CBDA", opacity: logo }}>
        Carruseles que se pueden verificar
      </div>
      <div style={{ position: "absolute", top: 640, width: "100%", display: "flex", justifyContent: "center" }}>
        <div
          style={{
            transform: `scale(${cta})`, padding: "34px 70px", borderRadius: 999, background: AURORA, fontFamily: INTER, fontWeight: 800,
            fontSize: 48, color: TEXTO, boxShadow: "0 20px 60px rgba(139,92,246,.55)", textShadow: "0 2px 10px rgba(10,13,24,.4)",
          }}
        >
          Creá tu primer carrusel
        </div>
      </div>
      <Kira poses={["sello", "senala", "sorpresa", "lista"]} x={540} y={1000} alto={780} desde={0} baila origen={inicio(4)} />
    </AbsoluteFill>
  );
};

const PIEZAS = [Lema, Agentes, Carrusel, Sello, Cierre];

// Música CC0 recortada para que el primer golpe caiga en el cuadro 0; sube al entrar y baja al final.
const PISTA = pistaPorId("happy-dance")!;
const RECORTE = Math.round(PISTA.golpes[0] * 30);
// Efectos: [cuadro global, id]. Pops de los agentes y los slides, golpe del sello y remate del llamado.
const EFECTOS_PROMO: [number, string][] = [
  [18, "pop"], [30, "pop"],
  [inicio(1), "sube"], ...[0, 1, 2, 3].map((i): [number, string] => [inicio(1) + 34 + i * 12, "pop"]),
  [inicio(2), "sube"], ...[0, 1, 2, 3, 4, 5].map((i): [number, string] => [inicio(2) + 14 + i * 9, "pop"]),
  [inicio(3), "sube"], [inicio(3) + 66, "golpe"],
  [inicio(4), "sube"], [inicio(4) + 30, "cierre"],
];

const Sonido: React.FC = () => (
  <>
    <Audio
      src={staticFile(PISTA.archivo)}
      startFrom={RECORTE}
      volume={(f) => interpolate(f, [0, 12, DURACION_PROMO - 30, DURACION_PROMO], [0, 0.55, 0.55, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })}
    />
    {EFECTOS_PROMO.map(([desde, id], i) => (
      <Sequence key={i} from={desde} durationInFrames={30}>
        <Audio src={staticFile(efectoPorId(id)!.archivo)} volume={id === "pop" ? 0.35 : 0.6} />
      </Sequence>
    ))}
  </>
);

export const PromoFidalia: React.FC = () => (
  <AbsoluteFill>
    <Fondo />
    <Sonido />
    {PIEZAS.map((Pieza, i) => (
      <Sequence key={i} from={inicio(i)} durationInFrames={ESCENAS[i]}>
        <Escena dur={ESCENAS[i]}>
          <Pieza />
        </Escena>
      </Sequence>
    ))}
  </AbsoluteFill>
);
