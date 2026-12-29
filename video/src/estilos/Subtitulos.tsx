// E5 · Estilo «Subtítulos virales»: el lenguaje de los creadores de contenido (sin copiar la interfaz de ninguna red).
// Mundo propio: azul cobalto eléctrico, subtítulos gigantes blancos con contorno y sombra dura, una píldora rosa que
// marca la palabra que suena y lo destacado en amarillo; barra de progreso arriba y stickers girados.
// Regla de rapidez (catalogo.ts): fondo estático, cada palabra = transform + opacidad, la píldora = un fondo de span;
// sombra dura sin desenfoque. Sin filter, blur ni mezclas (la foto, si hay, solo con un velo estático).
//   · Las palabras entran una a una repartidas en ~60 % de la escena (al compás si hay música) y QUEDAN: se lee la
//     frase entera mientras la píldora avanza (más legible que cambiar de a 3 palabras en una escena corta).
import React from "react";
import { AbsoluteFill, Img, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Foto } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { INTER, MONO } from "../comun/fuentes";
import { marcaCorta, contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen, type EfectoReel } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const COBALTO = "#1636FF";
const ROSA = "#FF2E93";
const AMARILLO = "#FFE14D";
const BLANCO = "#FFFFFF";
const NEGRO = "#0A0A12";
const ANCHO = 1080;
const SEGURA = { izq: 80, der: 140 };

/** Color detrás de la letra con efecto. El Peluche va sin color: así sale rosa (el celeste se perdía sobre el cobalto). */
const fondoDe = (efecto: EfectoReel, imagen?: Imagen) => (imagen || efecto === "peluche" ? undefined : COBALTO);

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Cobalto con una luz central y viñeta (estático).
const FONDO = `radial-gradient(80% 55% at 50% 45%, #3D5BFF 0%, ${COBALTO} 55%, #0B1A99 100%)`;

const Fondo: React.FC<{ imagen?: Imagen }> = ({ imagen }) => (
  <AbsoluteFill style={{ background: FONDO, overflow: "hidden" }}>
    {imagen && (
      <>
        <Foto imagen={imagen} />
        {/* Velo para que los subtítulos se lean sobre cualquier foto: más oscuro donde va el texto. */}
        <AbsoluteFill style={{ background: "linear-gradient(180deg, rgba(10,10,18,0.15) 0%, rgba(10,10,18,0.35) 40%, rgba(10,10,18,0.75) 75%, rgba(10,10,18,0.85) 100%)" }} />
      </>
    )}
  </AbsoluteFill>
);

/** Barra de progreso de la escena (arriba, como en las historias) y el usuario de la marca. */
/** El usuario del perfil: el de la persona o el nombre de su marca (nunca un @ inventado, que podría ser de otro). */
const usuarioDe = ({ marca, firma }: Guion): string =>
  firma ? (firma.usuario ? `@${firma.usuario}` : marca) : `@${marca.toLowerCase().replace(/[^a-z0-9]+/g, "")}`;

const Cabecera: React.FC<{ guion: Guion }> = ({ guion }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const avance = interpolate(frame, [0, Math.max(1, durationInFrames - 1)], [0, 1], limitar);
  const usuario = usuarioDe(guion);
  const logo = guion.firma?.logo;
  return (
    <>
      <div style={{ position: "absolute", top: 90, left: SEGURA.izq, right: SEGURA.izq, height: 8, borderRadius: 4, background: "rgba(255,255,255,0.3)" }}>
        <div style={{ width: "100%", height: "100%", borderRadius: 4, background: BLANCO, transformOrigin: "left", transform: `scaleX(${avance})` }} />
      </div>
      <div style={{ position: "absolute", top: 130, left: SEGURA.izq, display: "flex", alignItems: "center", gap: 18 }}>
        {logo ? <Img src={logo.src} alt={logo.alt} style={{ width: 72, height: 72, borderRadius: "50%" }} /> : (
        <div style={{ width: 64, height: 64, borderRadius: "50%", background: ROSA, border: `4px solid ${BLANCO}`, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: INTER, fontWeight: 900, fontSize: 32, color: BLANCO }}>
          {guion.marca.replace("@", "").slice(0, 1).toUpperCase()}
        </div>
        )}
        <span style={{ fontFamily: INTER, fontWeight: 800, fontSize: 34, color: BLANCO }}>{marcaCorta(usuario)}</span>
      </div>
    </>
  );
};

/** Sticker: una etiqueta girada con borde y sombra dura, que entra con un pop. */
const Sticker: React.FC<{ texto: string; en: number; x: number; y: number; giro?: number; fondo?: string; color?: string; tamano?: number }> = ({
  texto, en, x, y, giro = -6, fondo = AMARILLO, color = NEGRO, tamano = 54,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < en) return null;
  const s = spring({ frame: frame - en, fps, config: { damping: 9, mass: 0.5 } });
  return (
    <div style={{ position: "absolute", left: x, top: y, transform: `rotate(${giro}deg) scale(${interpolate(s, [0, 1], [0.3, 1])})`, transformOrigin: "left center" }}>
      <div style={{ background: fondo, color, fontFamily: INTER, fontWeight: 900, fontSize: tamano, textTransform: texto.startsWith("@") ? "none" : "uppercase", letterSpacing: "-0.02em", padding: "10px 26px", borderRadius: 18, border: `5px solid ${NEGRO}`, boxShadow: `8px 8px 0 ${NEGRO}` }}>
        {texto}
      </div>
    </div>
  );
};

/**
 * Subtítulos: las palabras entran una a una y quedan; la que suena va en la píldora rosa (pop de escala al entrar);
 * la destacada queda en amarillo. Blanco con contorno negro y sombra dura: se lee sobre el cobalto y sobre fotos.
 */
const Subtitulos: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number; abreYa?: boolean }> = ({
  texto, destacar, retraso, tamano, abreYa = false,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  // Repartidas en ~60 % de la escena: ni tan rápido que no se lea, ni tan lento que la última llegue al corte.
  const ventana = Math.max(12, Math.min(Math.round(durationInFrames * 0.6), durationInFrames - 44) - retraso);
  const paso = Math.max(3, Math.min(10, Math.floor(ventana / Math.max(1, palabras.length))));
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, paso, ventana);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  const ultima = entradas[entradas.length - 1] ?? 0;
  let activa = -1;
  entradas.forEach((e, i) => { if (frame >= e) activa = i; });
  if (frame > ultima + 14) activa = -1; // al terminar la frase, la píldora se va y queda el texto limpio
  const trazo = Math.max(4, Math.round(tamano * 0.06));
  const sombra = Math.round(tamano * 0.07);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: tamano * 0.16, rowGap: tamano * 0.12, textAlign: "center" }}>
      {palabras.map((p, i) => {
        const e = entradas[i] ?? retraso;
        if (frame < e) return <span key={i} data-palabra="" style={{ visibility: "hidden", fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1.1, textTransform: "uppercase", padding: `0 ${tamano * 0.14}px` }}>{p.texto}</span>;
        const s = spring({ frame: frame - e, fps, config: { damping: 10, mass: 0.4 } });
        const esActiva = i === activa;
        return (
          <span
            key={i}
            data-palabra=""
            style={{
              display: "inline-block", fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1.1, letterSpacing: "-0.03em",
              textTransform: "uppercase", padding: `0 ${tamano * 0.14}px`, borderRadius: tamano * 0.18,
              transform: `scale(${interpolate(s, [0, 1], [1.4, 1])}) rotate(${esActiva ? -2 : 0}deg)`,
              background: esActiva ? ROSA : "transparent",
              color: p.destacada && !esActiva ? AMARILLO : BLANCO,
              WebkitTextStroke: esActiva ? undefined : `${trazo}px ${NEGRO}`,
              paintOrder: "stroke fill",
              textShadow: esActiva ? undefined : `0 ${sombra}px 0 ${NEGRO}`,
            }}
          >
            {p.texto}
          </span>
        );
      })}
    </div>
  );
};

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 640, max: 140, min: 70, relacion: 0.7, interlineado: 1.25 });
  const golpe = alGolpe(usePulso(), 18, 22);
  const efecto = efectoEn(guion, "titulo");
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Cabecera guion={guion} />
      <div style={{ position: "absolute", top: 640, left: SEGURA.izq, right: SEGURA.izq }}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={-20} alinear="center" fondo={fondoDe(efecto, escena.imagen)}
            tamano={tamanoConEfecto(escena, efecto, ANCHO - 2 * SEGURA.izq, 760, 190, 60)} />
        ) : (
          <Subtitulos texto={escena.texto} destacar={escena.destacar} retraso={6} tamano={tamano} abreYa />
        )}
      </div>
      {/* Sin texto fijo: el guion no trae el idioma del Reel, así que el sticker es un símbolo. */}
      <Sticker texto="▶" en={golpe} x={SEGURA.izq + 10} y={450} giro={-7} fondo={AMARILLO} tamano={64} />
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 700, max: 120, min: 64, relacion: 0.7, interlineado: 1.25 });
  const efecto = efectoEn(guion, "titulo");
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Cabecera guion={guion} />
      <div style={{ position: "absolute", top: 640, left: SEGURA.izq, right: SEGURA.izq }}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={4} alinear="center" fondo={fondoDe(efecto, escena.imagen)}
            tamano={tamanoConEfecto(escena, efecto, ANCHO - 2 * SEGURA.izq, 760, 160, 56)} />
        ) : (
          <Subtitulos texto={escena.texto} destacar={escena.destacar} retraso={4} tamano={tamano} />
        )}
      </div>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const llega = alGolpe(usePulso(), 26, 30);
  const avance = interpolate(frame, [2, llega], [0, 1], { ...limitar, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const cuenta = contarHasta(avance, escena);
  const golpe = spring({ frame: frame - llega, fps, config: { damping: 8, mass: 0.4 } });
  const escala = 1 + 0.15 * Math.sin(Math.min(1, golpe) * Math.PI);
  const cifra = efectoEn(guion, "cifra");
  const tamNumero = cifra
    ? tamanoConEfecto(contarHasta(1, escena), cifra, ANCHO - 2 * SEGURA.izq, 420, 400, 120)
    : Math.min(380, Math.round(1300 / Math.max(2.4, largoNumero(escena))));
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 380, max: 92, min: 56, relacion: 0.7, interlineado: 1.25 });
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Cabecera guion={guion} />
      <div style={{ position: "absolute", top: 380, width: "100%", textAlign: "center", transform: `scale(${escala})` }}>
        {cifra ? (
          <TituloConEfecto texto={cifra === "peluche" ? contarHasta(1, escena) : cuenta} efecto={cifra} retraso={0} numero tamano={tamNumero}
            alinear="center" fondo={fondoDe(cifra, escena.imagen)} />
        ) : (
          <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: tamNumero, lineHeight: 1, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums", color: AMARILLO, WebkitTextStroke: `10px ${NEGRO}`, paintOrder: "stroke fill", textShadow: `0 16px 0 ${NEGRO}` }}>
            {cuenta}
          </span>
        )}
      </div>
      {escena.unidad && <Sticker texto={escena.unidad} en={llega} x={ANCHO / 2 + 40} y={380 + tamNumero * 0.9} giro={6} fondo={ROSA} color={BLANCO} tamano={60} />}
      <div style={{ position: "absolute", top: 380 + tamNumero + 140, left: SEGURA.izq, right: SEGURA.izq }}>
        <Subtitulos texto={escena.texto} destacar={escena.destacar} retraso={llega} tamano={tamano} />
      </div>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 420, max: 120, min: 64, relacion: 0.7, interlineado: 1.25 });
  const cierre = efectoEn(guion, "cierre");
  return (
    <AbsoluteFill>
      <Fondo />
      <Cabecera guion={guion} />
      <div style={{ position: "absolute", top: 560, left: SEGURA.izq, right: SEGURA.izq }}>
        {cierre ? (
          <TituloConEfecto texto={escena.texto} efecto={cierre} retraso={-20} alinear="center" fondo={fondoDe(cierre)}
            tamano={tamanoConEfecto(escena, cierre, ANCHO - 2 * SEGURA.izq, 520, 180, 52)} />
        ) : (
          <Subtitulos texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} retraso={4} tamano={tamano} abreYa />
        )}
      </div>
      <Sticker texto={usuarioDe(guion)} tamano={tamanoQueEntra(usuarioDe(guion), { ancho: 740, alto: 130, max: 54, min: 34 })} en={30} x={SEGURA.izq + 60} y={1140} giro={-4} fondo={BLANCO} />
      <div style={{ position: "absolute", top: 1440, left: SEGURA.izq, fontFamily: MONO, fontSize: 28, letterSpacing: "0.12em", color: "rgba(255,255,255,0.8)", opacity: pie }}>
        {guion.atribucion}
      </div>
      {credito && (
        <div style={{ position: "absolute", top: 1490, left: SEGURA.izq, right: SEGURA.der, fontFamily: MONO, fontSize: 24, letterSpacing: "0.08em", color: "rgba(255,255,255,0.8)", opacity: pie }}>
          {credito}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const EscenaSubtitulos: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
