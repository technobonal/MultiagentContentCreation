// E2 · Estilo «Efectos de texto»: el texto es el protagonista. Paleta aurora sobre tinta.
// Regla de rapidez (catalogo.ts): SOLO transformaciones, máscaras (overflow / clip-path) y contorno de texto; nada de
// `filter`, `drop-shadow`, `blur` ni mezclas por cuadro. El fondo es estático (Chrome lo pinta una vez por escena).
//   · Portada: cada palabra sube desde una ranura (revelado con máscara), al compás; la 1.ª ya está en el cuadro 0.
//   · Dato: el número en contorno se rellena de abajo hacia arriba mientras cuenta; la unidad se escribe después.
//   · Frase: letra por letra con rebote, palabra por palabra al compás.
//   · Cierre: la marca en contorno → relleno con el degradado; el CTA con revelado.
import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Foto } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { INTER, MONO } from "../comun/fuentes";
import { marcaCorta, contarHasta, partirPalabras, tamanoNumero, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const TINTA = "#0A0D18";
const BLANCO = "#F4F6FB";
const TENUE = "#9AA3B5";
const MAGENTA = "#FF4D9D";
const CIAN = "#22D3EE";
const GRADIENTE = "linear-gradient(100deg, #FF4D9D 0%, #8B5CF6 38%, #4C7DFF 70%, #22D3EE 100%)";
const SEGURA = { arriba: 200, abajo: 420, izq: 90, der: 150 };

const textoGradiente: React.CSSProperties = {
  backgroundImage: GRADIENTE,
  WebkitBackgroundClip: "text",
  backgroundClip: "text",
  WebkitTextFillColor: "transparent",
  color: "#8B5CF6",
};

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Fondo estático: dos luces de la aurora pintadas una vez (sin animar: no cuesta por cuadro).
const FONDO = `radial-gradient(120% 70% at 90% 5%, rgba(139,92,246,0.30), transparent 60%),
  radial-gradient(90% 60% at 0% 100%, rgba(34,211,238,0.16), transparent 60%), ${TINTA}`;

const Fondo: React.FC<{ imagen?: Imagen }> = ({ imagen }) => (
  <AbsoluteFill style={{ background: FONDO, overflow: "hidden" }}>
    {imagen && (
      <>
        <Foto imagen={imagen} />
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,13,24,0.55) 0%, rgba(10,13,24,0.8) 45%, rgba(10,13,24,0.95) 100%)" }} />
      </>
    )}
  </AbsoluteFill>
);

const Marca: React.FC<{ texto: string }> = ({ texto }) => (
  <div style={{ position: "absolute", top: 110, left: SEGURA.izq, fontFamily: MONO, fontSize: 26, letterSpacing: "0.3em", color: TENUE }}>
    <span style={{ color: MAGENTA }}>▍</span> {marcaCorta(texto).toUpperCase()}
  </div>
);

/** Cuadro de impacto: un destello que se apaga en 4 cuadros (opacidad de una capa lisa: casi gratis). */
const Destello: React.FC<{ en: number; color?: string }> = ({ en, color = BLANCO }) => {
  const frame = useCurrentFrame();
  const o = interpolate(frame, [en, en + 1, en + 5], [0, 0.32, 0], limitar);
  return o > 0 ? <AbsoluteFill style={{ background: color, opacity: o }} /> : null;
};

/** Palabra fantasma: enorme, en contorno, detrás del texto; se acerca despacio y da profundidad (solo transform). */
const Fantasma: React.FC<{ texto: string; top: number }> = ({ texto, top }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const z = interpolate(frame, [0, durationInFrames], [1.12, 1], limitar);
  const tam = Math.min(460, Math.round(1900 / Math.max(3, texto.length)));
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute", top, left: -30, whiteSpace: "nowrap", fontFamily: INTER, fontWeight: 900, fontSize: tam,
        lineHeight: 1, letterSpacing: "-0.05em", textTransform: "uppercase", color: "transparent",
        WebkitTextStroke: "2px rgba(139,92,246,0.35)", transform: `scale(${z})`, transformOrigin: "left center",
      }}
    >
      {texto}
    </div>
  );
};

/** Onda expansiva: un anillo que crece y se desvanece en el golpe (borde + transform, sin sombras). */
const Onda: React.FC<{ en: number; x: number; y: number }> = ({ en, x, y }) => {
  const frame = useCurrentFrame();
  const t = interpolate(frame, [en, en + 18], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  if (t <= 0 || t >= 1) return null;
  return (
    <div
      aria-hidden="true"
      style={{
        position: "absolute", left: x - 300, top: y - 300, width: 600, height: 600, borderRadius: "50%",
        border: `6px solid ${CIAN}`, opacity: 1 - t, transform: `scale(${0.3 + t * 1.2})`,
      }}
    />
  );
};

/** Cuándo entra cada palabra (al compás si hay música). Con `abreYa`, la 1.ª ya está en su lugar en el cuadro 0. */
function useEntradas(cantidad: number, retraso: number, paso: number, abreYa: boolean): number[] {
  const entradas = entradasDePalabras(usePulso(), cantidad, retraso, paso);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  return entradas;
}

/** Revelado con máscara: cada palabra sube desde una ranura invisible (overflow hidden + translateY). */
const Revelar: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number; abreYa?: boolean; paso?: number }> = ({
  texto, destacar, retraso, tamano, abreYa = false, paso = 3,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = useEntradas(palabras.length, retraso, paso, abreYa);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: tamano * 0.24, rowGap: tamano * 0.04 }}>
      {palabras.map((p, i) => {
        const s = spring({ frame: frame - (entradas[i] ?? retraso), fps, config: { damping: 15, mass: 0.7 } });
        return (
          // La ranura: recorta lo que está debajo de la línea base (la palabra «sale» de ahí).
          <span key={i} style={{ display: "inline-block", overflow: "hidden", paddingBottom: tamano * 0.08 }}>
            <span
              data-palabra=""
              data-avance={Math.min(1, s).toFixed(2)}
              style={{
                display: "inline-block",
                fontFamily: INTER,
                fontWeight: 900,
                fontSize: tamano,
                lineHeight: 1.02,
                letterSpacing: "-0.035em",
                textTransform: "uppercase",
                transform: `translateY(${interpolate(s, [0, 1], [112, 0])}%)`,
                ...(p.destacada ? textoGradiente : { color: BLANCO }),
              }}
            >
              {p.texto}
            </span>
          </span>
        );
      })}
    </div>
  );
};

/** Letra por letra con rebote: cada palabra entra al compás y sus letras caen una tras otra. */
const Rebote: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number }> = ({ texto, destacar, retraso, tamano }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = useEntradas(palabras.length, retraso, 3, false);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: tamano * 0.28, rowGap: tamano * 0.06, isolation: "isolate" }}>
      {palabras.map((p, i) => (
        <span key={i} data-palabra="" style={{ position: "relative", display: "inline-block", whiteSpace: "nowrap" }}>
          {/* Resaltador: una barra magenta barre detrás de la palabra destacada cuando termina de caer. */}
          {p.destacada && (
            <span
              aria-hidden="true"
              style={{
                position: "absolute", left: -8, right: -8, top: "38%", height: "48%", background: MAGENTA, opacity: 0.85,
                transformOrigin: "left", zIndex: -1,
                transform: `scaleX(${interpolate(frame, [(entradas[i] ?? retraso) + p.texto.length, (entradas[i] ?? retraso) + p.texto.length + 8], [0, 1], limitar)})`,
              }}
            />
          )}
          {[...p.texto].map((letra, j) => {
            const s = spring({ frame: frame - (entradas[i] ?? retraso) - j * Math.min(1, 8 / p.texto.length), fps, config: { damping: 9, mass: 0.5 } });
            return (
              <span
                key={j}
                style={{
                  display: "inline-block",
                  fontFamily: INTER,
                  fontWeight: 800,
                  fontSize: tamano,
                  lineHeight: 1.05,
                  textTransform: "uppercase",
                  opacity: Math.min(1, s * 2),
                  transform: `translateY(${interpolate(s, [0, 1], [-tamano * 0.7, 0])}px)`,
                  color: BLANCO,
                }}
              >
                {letra}
              </span>
            );
          })}
        </span>
      ))}
    </div>
  );
};

/** Contorno → relleno: el texto en contorno y, encima, la copia rellena que se descubre de abajo hacia arriba. */
const ContornoRelleno: React.FC<{ texto: string; avance: number; estilo: React.CSSProperties }> = ({ texto, avance, estilo }) => (
  <div style={{ position: "relative", display: "inline-block" }}>
    <div style={{ ...estilo, color: "transparent", WebkitTextStroke: `3px ${MAGENTA}` }}>{texto}</div>
    <div
      aria-hidden="true"
      style={{ ...estilo, ...textoGradiente, position: "absolute", inset: 0, clipPath: `inset(${(1 - avance) * 100}% 0 0 0)` }}
    >
      {texto}
    </div>
  </div>
);

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const linea = interpolate(frame, [10, 34], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  const tamano = tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 1500 - 620, max: 128, min: 56 });
  const impacto = alGolpe(usePulso(), 8, 10);
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Fantasma texto={(escena.destacar ?? escena.texto).split(" ").at(-1) ?? ""} top={300} />
      <Marca texto={guion.marca} />
      <div style={{ position: "absolute", top: 620, left: SEGURA.izq, right: SEGURA.der }}>
        {efectoEn(guion, "titulo") ? (
          // R2: la letra con efecto (los textos grandes, según `efecto_en`).
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "titulo")!} retraso={-20}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, 1080 - SEGURA.izq - SEGURA.der, 1500 - 620 - 60, 170, 56)} />
        ) : (
          <Revelar texto={escena.texto} destacar={escena.destacar} retraso={8} tamano={tamano} abreYa />
        )}
        {/* Línea de acento: se dibuja de izquierda a derecha (scaleX, sin repintar el texto). */}
        <div style={{ marginTop: 28, height: 10, width: 260, background: GRADIENTE, transformOrigin: "left", transform: `scaleX(${linea})` }} />
      </div>
      <Destello en={impacto} />
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const tamano = tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 1500 - 600, max: 104, min: 52, relacion: 0.66 });
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Marca texto={guion.marca} />
      <div style={{ position: "absolute", top: 600, left: SEGURA.izq, right: SEGURA.der }}>
        {efectoEn(guion, "titulo") ? (
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "titulo")!} retraso={6}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, 1080 - SEGURA.izq - SEGURA.der, 1500 - 600, 140, 52)} />
        ) : (
          <Rebote texto={escena.texto} destacar={escena.destacar} retraso={6} tamano={tamano} />
        )}
      </div>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  // La cuenta y el relleno terminan juntos, en un golpe (sin música, en el cuadro 36).
  const llega = alGolpe(usePulso(), 30, 36);
  const avance = interpolate(frame, [4, llega], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  const cuenta = contarHasta(avance, escena);
  // Golpe: al terminar de contar el número late (sube 12 % y vuelve con resorte).
  const { fps } = useVideoConfig();
  const golpe = spring({ frame: frame - llega, fps, config: { damping: 8, mass: 0.4 } });
  const escala = 1 + 0.12 * Math.sin(Math.min(1, golpe) * Math.PI);
  const largo = escena.unidad.length;
  const letras = largo === 0 ? 0 : Math.floor(interpolate(frame, [llega, llega + largo * 3], [0, largo], limitar));
  const numero: React.CSSProperties = {
    fontFamily: INTER,
    fontWeight: 900,
    fontSize: tamanoNumero(escena, 930, 380),
    lineHeight: 1,
    letterSpacing: "-0.06em",
    fontVariantNumeric: "tabular-nums",
  };
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Marca texto={guion.marca} />
      <Onda en={llega} x={SEGURA.izq + 220} y={640} />
      {/* Centrado en la pantalla: el golpe pesa más en el medio que pegado arriba. */}
      <div style={{ position: "absolute", top: 450, left: SEGURA.izq - 10, transform: `scale(${escala})`, transformOrigin: "left center" }}>
        {efectoEn(guion, "cifra") ? (
          <TituloConEfecto texto={efectoEn(guion, "cifra") === "peluche" ? contarHasta(1, escena) : cuenta} efecto={efectoEn(guion, "cifra")!}
            retraso={2} numero tamano={tamanoConEfecto(contarHasta(1, escena), efectoEn(guion, "cifra")!, 1080 - SEGURA.izq - SEGURA.der, 700, Math.round(tamanoNumero(escena, 930, 380) * 1.15), 120)} />
        ) : (
          <ContornoRelleno texto={cuenta} avance={avance} estilo={numero} />
        )}
      </div>
      <Destello en={llega} color={CIAN} />
      <div style={{ position: "absolute", top: 860, left: SEGURA.izq, fontFamily: MONO, fontSize: 64, letterSpacing: "0.3em", color: CIAN }}>
        {escena.unidad.toUpperCase().slice(0, letras)}
      </div>
      <div style={{ position: "absolute", top: 1000, left: SEGURA.izq, right: SEGURA.der }}>
        <Revelar texto={escena.texto} destacar={escena.destacar} retraso={18} tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 380, max: 76, min: 44, anchoLetra: 0.72 })} />
      </div>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const relleno = interpolate(frame, [6, 34], [0, 1], { ...limitar, easing: Easing.inOut(Easing.cubic) });
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const marca: React.CSSProperties = { fontFamily: INTER, fontWeight: 900, fontSize: tamanoQueEntra(guion.marca, { ancho: 860, alto: 340, max: 150, min: 56 }), lineHeight: 1, letterSpacing: "-0.04em", maxWidth: 900, textAlign: "center" };
  return (
    <AbsoluteFill>
      <Fondo />
      <div style={{ position: "absolute", top: 520, width: "100%", textAlign: "center", display: "flex", justifyContent: "center" }}>
        {efectoEn(guion, "cierre") ? (
          <TituloConEfecto texto={guion.marca} efecto={efectoEn(guion, "cierre")!} alinear="center" retraso={4}
            tamano={tamanoConEfecto(guion.marca, efectoEn(guion, "cierre")!, 1080 - SEGURA.izq - SEGURA.der, 300, 220, 80)} />
        ) : (
          <ContornoRelleno texto={guion.marca} avance={relleno} estilo={marca} />
        )}
      </div>
      <div style={{ position: "absolute", top: 1000, left: SEGURA.izq, right: SEGURA.der }}>
        {efectoEn(guion, "cierre") ? (
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "cierre")!} retraso={14}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "cierre")!, 1080 - SEGURA.izq - SEGURA.der, 300, 90, 44)} />
        ) : (
          <Revelar texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} retraso={14} tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 330, max: 80, min: 48, anchoLetra: 0.72 })} />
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

export const EscenaEfectosTexto: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
