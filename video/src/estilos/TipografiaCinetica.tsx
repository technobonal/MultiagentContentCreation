// Estilo «Tipografía cinética» con la paleta aurora 2026: palabras que entran golpeando,
// fondo de aurora en movimiento, partículas y un barrido de luz sobre el título.
import React from "react";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";
import { AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Foto } from "../comun/Foto";
import type { Imagen } from "../guion";
import { efectoEn } from "../guion";
import type { Escena, EscenaCierre, EscenaDato, EscenaFrase, EscenaPortada, Guion } from "../guion";
import { INTER, MONO } from "../comun/fuentes";
import { marcaCorta, contarHasta, partirPalabras, tamanoNumero, tamanoQueEntra } from "../comun/texto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";

const TINTA = "#0A0D18";
const BLANCO = "#F4F6FB";
const TENUE = "#9AA3B5";
const GRADIENTE = "linear-gradient(100deg, #FF4D9D 0%, #8B5CF6 38%, #4C7DFF 70%, #22D3EE 100%)";
const SEGURA = { arriba: 200, abajo: 420, izq: 90, der: 150 };

const textoGradiente: React.CSSProperties = {
  backgroundImage: GRADIENTE,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  WebkitTextFillColor: "transparent",
  color: "#8B5CF6",
};

// R2 · Cada mancha era un círculo con `filter: blur(140px)`: Chrome lo desenfocaba de nuevo en cada cuadro y el estilo
// tardaba ~6 veces más que Póster plano. Ahora es un degradado radial con el MISMO perfil (el de un disco de diámetro
// r desenfocado con σ = 140 px, calculado una vez y muestreado cada 10 % del alcance = r/2 + 3σ): se ve igual y cuesta
// lo que pintar un div.
const PERFIL_BLUR: Record<number, number[]> = {
  620: [0.919, 0.889, 0.798, 0.646, 0.456, 0.272, 0.133, 0.052, 0.016, 0.003, 0],
  720: [0.968, 0.948, 0.879, 0.745, 0.552, 0.343, 0.172, 0.067, 0.02, 0.004, 0],
  640: [0.932, 0.904, 0.817, 0.667, 0.475, 0.286, 0.14, 0.055, 0.016, 0.003, 0],
};
const degradadoMancha = (color: string, r: number) => {
  const [rr, gg, bb] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const paradas = (PERFIL_BLUR[r] ?? []).map((a, i) => `rgba(${rr},${gg},${bb},${a}) ${i * 10}%`);
  return `radial-gradient(circle closest-side, ${paradas.join(", ")})`;
};
const MANCHAS = [
  { color: "#FF4D9D", x: 200, y: 400, r: 620, v: 0.021, f: 0 },
  { color: "#8B5CF6", x: 820, y: 900, r: 720, v: 0.017, f: 2 },
  { color: "#22D3EE", x: 300, y: 1500, r: 640, v: 0.024, f: 4 },
].map((m) => ({ ...m, alcance: Math.round(m.r / 2 + 3 * 140), fondo: degradadoMancha(m.color, m.r) }));

// Tres manchas de color difuminadas que se mueven lento: la «aurora».
const Aurora: React.FC = () => {
  const frame = useCurrentFrame();
  const manchas = MANCHAS;
  return (
    <AbsoluteFill style={{ background: TINTA, overflow: "hidden" }}>
      {manchas.map((m, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            width: m.alcance * 2,
            height: m.alcance * 2,
            left: m.x - m.alcance + Math.sin(frame * m.v + m.f) * 140,
            top: m.y - m.alcance + Math.cos(frame * m.v * 0.8 + m.f) * 120,
            background: m.fondo,
            opacity: 0.38,
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

// F1 · Con foto: la foto a pantalla completa bajo un velo de tinta (para leer el texto) y la aurora encima, tenue.
const FondoConFoto: React.FC<{ imagen?: Imagen }> = ({ imagen }) => {
  if (!imagen) return <Aurora />;
  return (
    <AbsoluteFill style={{ background: TINTA, overflow: "hidden" }}>
      <Foto imagen={imagen} filtro="saturate(1.1) contrast(1.05)" />
      <AbsoluteFill
        style={{
          background: `linear-gradient(180deg, rgba(10,13,24,0.35) 0%, rgba(10,13,24,0.62) 38%, rgba(10,13,24,0.9) 72%, ${TINTA} 100%)`,
        }}
      />
      <AbsoluteFill style={{ opacity: 0.55, mixBlendMode: "screen" }}>
        <Aurora />
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

// Partículas que suben; `random` con semilla da el mismo resultado en cada render.
const Particulas: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      {new Array(36).fill(0).map((_, i) => {
        const x = random(`x${i}`) * 1080;
        const velocidad = 1.2 + random(`v${i}`) * 2.6;
        const y = (((random(`y${i}`) * 1920 - frame * velocidad) % 1920) + 1920) % 1920;
        const tam = 3 + random(`t${i}`) * 6;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: x,
              top: y,
              width: tam,
              height: tam,
              borderRadius: "50%",
              background: i % 3 === 0 ? "#FF4D9D" : i % 3 === 1 ? "#22D3EE" : BLANCO,
              opacity: 0.25 + random(`o${i}`) * 0.5,
              boxShadow: `0 0 ${tam * 3}px currentColor`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

// Cada palabra entra golpeando: grande, borrosa y transparente → su lugar.
const PalabrasGolpe: React.FC<{
  texto: string; destacar?: string; retraso: number; tamano: number; paso?: number; abreYa?: boolean;
}> = ({
  texto,
  destacar,
  retraso,
  tamano,
  paso = 3, // c5-8b: más rápido (antes 5)
  abreYa = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  // S3: con música, cada palabra entra en un golpe (o subdivisión); sin música, cada `paso` cuadros.
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, paso);
  // R2c · Cold open: en la portada la primera palabra ya está en su lugar en el cuadro 0 (antes el Reel abría ~0,7 s
  // con el fondo solo: se perdía el gancho y la miniatura salía vacía). Las demás siguen golpeando al compás.
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  const fin = (entradas.at(-1) ?? retraso) + paso + 8;
  const barrido = interpolate(frame, [fin, fin + 26], [-40, 140], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (
    <div style={{ position: "relative" }}>
      <div style={{ display: "flex", flexWrap: "wrap", columnGap: tamano * 0.26, rowGap: tamano * 0.02 }}>
        {palabras.map((p, i) => {
          const s = spring({ frame: frame - (entradas[i] ?? retraso), fps, config: { damping: 13, mass: 0.6 } });
          return (
            <span
              key={i}
              // VL2b: marca para el láser del Director en la mesa de armado (no cambia el render del MP4).
              data-palabra=""
              data-avance={Math.min(1, s).toFixed(2)}
              style={{
                display: "inline-block",
                fontFamily: INTER,
                fontWeight: 900,
                fontSize: tamano,
                lineHeight: 1.02,
                letterSpacing: "-0.04em",
                textTransform: "uppercase",
                opacity: Math.min(1, s * 1.4),
                transform: `scale(${interpolate(s, [0, 1], [2.1, 1])})`,
                // R2b: el golpe termina NÍTIDO. Antes, cuando el resorte se pasaba de 1, el blur daba negativo, Chrome lo
                // descartaba y la palabra quedaba con el último blur (borrosa ya en su lugar). Ahora se acota a 0 y, en
                // su lugar, va sin `filter` (Chrome no arma una capa por palabra: más rápido).
                filter: s < 0.995 ? `blur(${interpolate(s, [0, 1], [18, 0], { extrapolateRight: "clamp" })}px)` : undefined,
                ...(p.destacada ? textoGradiente : { color: BLANCO }),
              }}
            >
              {p.texto}
            </span>
          );
        })}
      </div>
      {/* R2b: el brillo solo existe mientras cruza (antes y después es transparente y costaba lo mismo). */}
      {barrido > -40 && barrido < 140 && <div
        style={{
          position: "absolute",
          inset: "-10% -5%",
          background: `linear-gradient(105deg, transparent ${barrido - 12}%, rgba(255,255,255,0.35) ${barrido}%, transparent ${barrido + 12}%)`,
          mixBlendMode: "overlay",
          pointerEvents: "none",
        }}
      />}
    </div>
  );
};

const Marca: React.FC<{ texto: string }> = ({ texto }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [0, 12], [0, 1], { extrapolateRight: "clamp" });
  return (
    <div style={{ position: "absolute", top: SEGURA.arriba, left: SEGURA.izq, display: "flex", alignItems: "center", gap: 18, opacity: o }}>
      <div style={{ width: 22, height: 22, borderRadius: 6, backgroundImage: GRADIENTE }} />
      <span style={{ fontFamily: MONO, fontSize: 30, letterSpacing: "0.3em", color: TENUE, textTransform: "uppercase" }}>{marcaCorta(texto)}</span>
    </div>
  );
};

const Portada: React.FC<{ escena: EscenaPortada | EscenaFrase; guion: Guion }> = ({ escena, guion }) => (
  <AbsoluteFill>
    <FondoConFoto imagen={escena.imagen} />
    <Particulas />
    <Marca texto={guion.marca} />
    <div style={{ position: "absolute", top: 620, left: SEGURA.izq, right: SEGURA.der }}>
      {efectoEn(guion, "titulo") ? (
        // R1: la frase entera con el efecto elegido. En la portada ya está en su lugar en el cuadro 0 (cold open).
        <TituloConEfecto
          texto={escena.texto}
          efecto={efectoEn(guion, "titulo")!}
          retraso={escena.tipo === "portada" ? -30 : 8}
          tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, 1080 - SEGURA.izq - SEGURA.der, 1500 - 620, 170, 56)}
        />
      ) : (
        <PalabrasGolpe
          texto={escena.texto}
          destacar={escena.destacar}
          retraso={8}
          abreYa={escena.tipo === "portada"}
          // Caja: desde top 620 hasta la zona segura de abajo (1920 − 420), entre los márgenes laterales.
          tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 1500 - 620, max: 124, min: 56 })}
        />
      )}
    </div>
  </AbsoluteFill>
);

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  // S3: la cuenta termina justo en un golpe (sin música, en el cuadro 36 como antes).
  const llega = alGolpe(usePulso(), 30, 36);
  const tamNumero = tamanoNumero(escena, 930, 520);
  const cuenta = contarHasta(
    interpolate(frame, [4, llega], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }),
    escena,
  );
  const entrada = spring({ frame, fps, config: { damping: 12 } });
  const brillo = 0.55 + Math.sin(frame / 7) * 0.2;
  // La unidad se escribe letra por letra, como en una terminal. Sin unidad ("" es válido en el contrato) no hay nada
  // que escribir: el rango [llega, llega] tumbaba el render («inputRange must be strictly monotonically increasing»).
  const largo = escena.unidad.length;
  const letras = largo === 0 ? 0 : Math.floor(interpolate(frame, [llega, llega + largo * 3], [0, largo], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }));
  const cursor = Math.floor(frame / 8) % 2 === 0;
  return (
    <AbsoluteFill>
      <FondoConFoto imagen={escena.imagen} />
      <Particulas />
      <Marca texto={guion.marca} />
      {efectoEn(guion, "cifra") ? (
        // R2: la cifra gigante con la letra del Reel.
        <div style={{ position: "absolute", top: 300 + (520 - tamNumero), left: SEGURA.izq - 10 }}>
          <TituloConEfecto texto={efectoEn(guion, "cifra") === "peluche" ? contarHasta(1, escena) : cuenta} efecto={efectoEn(guion, "cifra")!} tamano={tamNumero} retraso={2} numero />
        </div>
      ) : (
      <div
        style={{
          position: "absolute",
          top: 300 + (520 - tamNumero), // apoyado sobre la unidad
          left: SEGURA.izq - 10,
          fontFamily: INTER,
          fontWeight: 900,
          fontSize: tamNumero,
          lineHeight: 1,
          letterSpacing: "-0.07em",
          fontVariantNumeric: "tabular-nums",
          transform: `scale(${interpolate(entrada, [0, 1], [0.6, 1])})`,
          transformOrigin: "left center",
          filter: `drop-shadow(0 0 60px rgba(139,92,246,${brillo}))`,
          ...textoGradiente,
        }}
      >
        {cuenta}
      </div>
      )}
      <div style={{ position: "absolute", top: 860, left: SEGURA.izq, fontFamily: MONO, fontSize: 64, letterSpacing: "0.3em", color: "#22D3EE" }}>
        {escena.unidad.toUpperCase().slice(0, letras)}
        <span style={{ opacity: cursor ? 1 : 0 }}>▍</span>
      </div>
      <div style={{ position: "absolute", top: 1020, left: SEGURA.izq, right: SEGURA.der }}>
        <PalabrasGolpe texto={escena.texto} destacar={escena.destacar} retraso={18} tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 460, max: 60, min: 40 })} paso={3} />
      </div>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const anillo = spring({ frame, fps, config: { damping: 14 } });
  const pie = interpolate(frame, [40, 56], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  return (
    <AbsoluteFill>
      <Aurora />
      <Particulas />
      <div
        style={{
          position: "absolute",
          width: 640,
          height: 640,
          left: 220,
          top: 300,
          borderRadius: "50%",
          background: `conic-gradient(from ${frame * 3}deg, #FF4D9D, #8B5CF6, #4C7DFF, #22D3EE, #FF4D9D)`,
          WebkitMask: "radial-gradient(circle, transparent 61%, #000 62%)",
          mask: "radial-gradient(circle, transparent 61%, #000 62%)",
          transform: `scale(${anillo}) rotate(${(1 - anillo) * -90}deg)`,
          filter: "drop-shadow(0 0 40px rgba(255,77,157,0.5))",
        }}
      />
      {efectoEn(guion, "cierre") ? (
        // R2: la marca gigante del cierre con la letra del Reel.
        <div style={{ position: "absolute", top: 432, height: 376, left: 310, width: 460, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <TituloConEfecto texto={guion.marca} efecto={efectoEn(guion, "cierre")!} alinear="center" retraso={4}
            tamano={tamanoConEfecto(guion.marca, efectoEn(guion, "cierre")!, 400, 260, 160, 40)} />
        </div>
      ) : (
      <div
        style={{
          position: "absolute",
          // Centrada en el anillo: un nombre de varias palabras baja de renglón sin salirse.
          top: 432,
          height: 400,
          left: 310,
          width: 460,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          textAlign: "center",
          lineHeight: 1.05,
          fontFamily: INTER,
          fontWeight: 900,
          fontSize: tamanoQueEntra(guion.marca, { ancho: 460, alto: 300, max: 120, min: 34, anchoLetra: 0.54 }),
          letterSpacing: "-0.04em",
          color: BLANCO,
          opacity: anillo,
        }}
      >
        {guion.marca}
      </div>
      )}
      <div style={{ position: "absolute", top: 1100, left: SEGURA.izq, right: SEGURA.der }}>
        {efectoEn(guion, "cierre") ? (
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "cierre")!} retraso={12}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "cierre")!, 1080 - SEGURA.izq - SEGURA.der, 300, 120, 44)} />
        ) : (
        <PalabrasGolpe texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} retraso={12} tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 250, max: 84, min: 44 })} />
        )}
      </div>
      <div style={{ position: "absolute", top: 1440, left: SEGURA.izq, fontFamily: MONO, fontSize: 28, letterSpacing: "0.12em", color: TENUE, opacity: pie }}>
        {guion.atribucion}
      </div>
      {credito && (
        <div style={{ position: "absolute", top: 1490, left: SEGURA.izq, right: SEGURA.der, fontFamily: MONO, fontSize: 24, letterSpacing: "0.08em", color: TENUE, opacity: pie }}>
          {credito}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const EscenaTipografiaCinetica: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada" || escena.tipo === "frase") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
