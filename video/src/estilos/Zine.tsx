// E7 · Estilo «Zine»: collage punk hecho a mano (lenguaje gráfico DIY, original: sin obras ni personajes de terceros).
// Mundo propio: papel kraft OSCURO con fibras y trama, recortes grandes de papel rojo y negro de fondo; letras «de
// rescate» recortadas una por una de revistas distintas (otro papel, otra tipografía, otro giro, bordes rotos); tiras
// de papel rotas con cada palabra; cinta adhesiva; foto fotocopiada pegada con cinta; marcador amarillo que encierra lo
// destacado; un sello de tinta roja con la marca que golpea al compás. Rojo, amarillo, rosa y negro: nada de beige.
// Regla de rapidez (catalogo.ts): todo es transform y clip-path precalculados (semilla fija: el mismo recorte en cada
// cuadro); el «hervor» de stop-motion alterna 3 juegos cada 2 cuadros (no se recalcula nada); sombras duras sin
// desenfoque; fondo estático. El único filtro es gris + contraste sobre la foto (matriz de color, barata).
//   · Portada: el titular en letras de rescate que se pegan al compás; sello en el golpe.
//   · Dato: cada cifra recortada de otro papel, golpe con temblor; la unidad en una cinta; el texto en tiras.
//   · Frase: tiras de papel pegadas al compás; lo destacado en rojo con el círculo de marcador.
//   · Cierre: la marca en letras de rescate, el CTA en tiras y el sello con la marca. Sin textos fijos de un idioma.
import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { encajar, Foto, useProporcion } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { BEBAS, INTER, MONO } from "../comun/fuentes";
import { marcaCorta, contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const KRAFT = "#2E2015";
const PAPEL = "#F3EEE2"; // solo en recortes chicos: el fondo nunca es claro
const NEGRO = "#121212";
const ROJO = "#FF2D2D";
const AMARILLO = "#FFE600";
const ROSA = "#FF4FB0";
const ANCHO = 1080;
const SEGURA = { izq: 80, der: 140 };

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Papeles de «revista» para las letras de rescate (fondo, tinta) y sus tipografías.
const PAPELES = [
  { fondo: PAPEL, tinta: NEGRO },
  { fondo: AMARILLO, tinta: NEGRO },
  { fondo: ROJO, tinta: PAPEL },
  { fondo: NEGRO, tinta: AMARILLO },
  { fondo: ROSA, tinta: NEGRO },
  { fondo: PAPEL, tinta: ROJO },
] as const;
const FUENTES = [
  { familia: INTER, peso: 900, escala: 1 },
  { familia: BEBAS, peso: 400, escala: 1.18 },
  { familia: MONO, peso: 700, escala: 0.92 },
  { familia: "serif", peso: 700, escala: 1.02 },
] as const;

/** Borde roto: un polígono con los cuatro lados dentados (semilla fija = el mismo recorte siempre). Dientes en %. */
function roto(semilla: string, diente = 6, dienteLado = diente): string {
  const r = (i: number) => random(`${semilla}-${i}`) * diente;
  const lado = (i: number) => random(`${semilla}-${i}`) * dienteLado;
  const pts: string[] = [];
  for (let i = 0; i <= 5; i++) pts.push(`${i * 20}% ${r(i)}%`);
  for (let i = 1; i <= 3; i++) pts.push(`${100 - lado(10 + i)}% ${i * 25}%`);
  for (let i = 5; i >= 0; i--) pts.push(`${i * 20}% ${100 - r(20 + i)}%`);
  for (let i = 3; i >= 1; i--) pts.push(`${lado(30 + i)}% ${i * 25}%`);
  return `polygon(${pts.join(", ")})`;
}

/** Stop-motion: cada 2 cuadros alterna entre 3 juegos de desvío (giro y desplazamiento chiquitos). */
function useHervor() {
  const frame = useCurrentFrame();
  return Math.floor(frame / 2) % 3;
}
const desvio = (semilla: string, juego: number) => ({
  giro: (random(`${semilla}-g${juego}`) - 0.5) * 1.6,
  dx: (random(`${semilla}-x${juego}`) - 0.5) * 3,
  dy: (random(`${semilla}-y${juego}`) - 0.5) * 3,
});

const Fondo: React.FC<{ semilla: string }> = ({ semilla }) => {
  // Recortes del collage, siempre en los bordes (el centro queda para el texto). `trama`: puntos impresos encima;
  // `diario`: columnas de líneas grises que imitan un recorte de diario (sin texto legible).
  const piezas = useMemo(
    () => [
      { color: NEGRO, x: 620, y: -110, w: 600, h: 360, giro: 7, trama: "rgba(255,45,45,0.55)", diario: false },
      { color: PAPEL, x: -90, y: 120, w: 300, h: 240, giro: -9, trama: "", diario: true },
      { color: AMARILLO, x: 930, y: 760, w: 260, h: 300, giro: 11, trama: "rgba(18,18,18,0.22)", diario: false },
      { color: ROJO, x: -120, y: 1560, w: 520, h: 420, giro: -8, trama: "rgba(18,18,18,0.28)", diario: false },
      { color: PAPEL, x: 380, y: 1700, w: 380, h: 260, giro: 4, trama: "", diario: true },
      { color: ROSA, x: 800, y: 1610, w: 380, h: 360, giro: 13, trama: "rgba(255,255,255,0.35)", diario: false },
    ].map((p, i) => ({ ...p, clip: roto(`${semilla}-f${i}`, 5) })),
    [semilla],
  );
  return (
    <AbsoluteFill style={{ overflow: "hidden", background: `radial-gradient(120% 80% at 50% 40%, #4A3422 0%, ${KRAFT} 60%, #160F09 100%)` }}>
      {/* Fibras del papel y trama de puntos en una esquina: degradados estáticos. */}
      <AbsoluteFill style={{ backgroundImage: "repeating-linear-gradient(17deg, rgba(255,255,255,0.03) 0 2px, transparent 2px 9px), repeating-linear-gradient(-63deg, rgba(0,0,0,0.12) 0 1px, transparent 1px 13px)" }} />
      <div style={{ position: "absolute", left: 0, top: 0, width: 520, height: 520, clipPath: "polygon(0 0, 100% 0, 0 100%)", backgroundImage: `radial-gradient(circle, rgba(255,45,45,0.6) 3px, transparent 3.6px)`, backgroundSize: "22px 22px" }} />
      {piezas.map((p, i) => (
        <div
          key={i}
          style={{
            position: "absolute", left: p.x, top: p.y, width: p.w, height: p.h, clipPath: p.clip, transform: `rotate(${p.giro}deg)`,
            backgroundColor: p.color,
            backgroundImage: p.diario
              ? "repeating-linear-gradient(180deg, rgba(18,18,18,0.38) 0 5px, transparent 5px 16px), linear-gradient(90deg, transparent 47%, " + PAPEL + " 47% 53%, transparent 53%)"
              : p.trama ? `radial-gradient(circle, ${p.trama} 3px, transparent 3.6px)` : undefined,
            backgroundSize: p.diario ? "100% 16px, 100% 100%" : "20px 20px",
            backgroundPosition: p.diario ? "0 22px, 0 0" : undefined,
          }}
        />
      ))}
    </AbsoluteFill>
  );
};

/** Cinta adhesiva amarilla translúcida con los extremos cortados en zigzag. */
const Cinta: React.FC<{ x?: number; y?: number; ancho?: number; giro?: number; children?: React.ReactNode }> = ({ x, y, ancho = 200, giro = -8, children }) => (
  <div
    style={{
      position: x === undefined ? "relative" : "absolute", left: x, top: y, width: children ? undefined : ancho, minWidth: ancho, height: children ? undefined : 52,
      padding: children ? "10px 34px 6px" : 0, transform: `rotate(${giro}deg)`,
      background: "rgba(255,230,0,0.72)",
      clipPath: "polygon(0 8%, 4% 0, 8% 10%, 92% 0, 96% 12%, 100% 2%, 100% 92%, 96% 100%, 92% 88%, 8% 100%, 4% 90%, 0 100%)",
      fontFamily: BEBAS, color: NEGRO, whiteSpace: "nowrap",
    }}
  >
    {children}
  </div>
);

/**
 * Letras de rescate: cada letra es un recorte de otra «revista» (papel, tipografía, giro y tamaño), con borde roto y
 * sombra dura. Cada palabra se pega de un golpe al compás; sus letras, una por cuadro.
 */
const Rescate: React.FC<{ texto: string; destacar?: string; tamano: number; retraso: number; semilla: string; abreYa?: boolean; aire?: number }> = ({
  texto, destacar, tamano, retraso, semilla, abreYa = false, aire = 0,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const juego = useHervor();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 5);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  const letras = useMemo(
    () =>
      palabras.map((p, i) =>
        [...p.texto].map((c, j) => {
          const s = `${semilla}-${i}-${j}`;
          const papel = (p.destacada ? PAPELES[j % 2 === 0 ? 2 : 1] : PAPELES[Math.floor(random(`${s}-p`) * PAPELES.length)]) ?? PAPELES[0];
          return {
            c, papel, fuente: FUENTES[Math.floor(random(`${s}-f`) * FUENTES.length)] ?? FUENTES[0],
            giro: (random(`${s}-r`) - 0.5) * (aire > 0 ? 9 : 14), dy: (random(`${s}-y`) - 0.5) * tamano * 0.12,
            escala: 0.88 + random(`${s}-e`) * 0.24, clip: roto(s, 7),
          };
        }),
      ),
    [texto, destacar, semilla, tamano, aire],
  );
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: tamano * (0.32 + aire * 0.4), rowGap: tamano * (0.16 + aire * 0.5) }}>
      {letras.map((palabra, i) => {
        const e = entradas[i] ?? retraso;
        return (
          <span key={i} style={{ display: "inline-flex", alignItems: "center" }}>
            {palabra.map((l, j) => {
              const t = frame - e - Math.floor(j * Math.min(1, 8 / palabra.length));
              if (t < 0) return <span key={j} style={{ display: "inline-block", width: tamano * 0.62 * l.escala }} />;
              const s = spring({ frame: t, fps, config: { damping: 11, mass: 0.4 } });
              const h = desvio(`${semilla}-${i}-${j}`, juego);
              return (
                <span
                  key={j}
                  data-palabra=""
                  style={{
                    display: "inline-block", marginRight: tamano * (aire * 0.07 - 0.03), padding: `${tamano * 0.06}px ${tamano * 0.1}px ${tamano * 0.02}px`,
                    background: l.papel.fondo, color: l.papel.tinta, clipPath: l.clip,
                    fontFamily: l.fuente.familia, fontWeight: l.fuente.peso, fontSize: tamano * l.escala * l.fuente.escala, lineHeight: 1,
                    textTransform: "uppercase",
                    transform: `translate(${h.dx}px, ${l.dy + h.dy}px) rotate(${l.giro + h.giro}deg) scale(${interpolate(s, [0, 1], [1.7, 1])})`,
                    opacity: Math.min(1, s * 3),
                  }}
                >
                  {l.c === " " ? " " : l.c}
                </span>
              );
            })}
          </span>
        );
      })}
    </div>
  );
};

/** Círculo de marcador amarillo que se dibuja alrededor de lo destacado (un trazo SVG con dashoffset). */
const Marcador: React.FC<{ desde: number }> = ({ desde }) => {
  const frame = useCurrentFrame();
  const avance = interpolate(frame, [desde, desde + 12], [1, 0], limitar);
  if (frame < desde) return null;
  return (
    <svg aria-hidden="true" viewBox="0 0 200 100" preserveAspectRatio="none" style={{ position: "absolute", inset: "-26% -12%", width: "124%", height: "152%", overflow: "visible", pointerEvents: "none" }}>
      <path d="M8 56 C6 14 192 6 194 46 C196 90 22 98 12 60 C8 40 46 20 96 16" fill="none" stroke={AMARILLO} strokeWidth={7} strokeLinecap="round" pathLength={1} strokeDasharray={1} strokeDashoffset={avance} vectorEffect="non-scaling-stroke" />
    </svg>
  );
};

/** El diente del costado, en % del ancho de la tira: en una palabra larga, un 9 % fijo se comía la 1.ª y la última letra. */
const dienteDeTira = (palabra: string): number => Math.min(9, 16 / (palabra.length * 0.6 + 0.44));

/** Tiras de papel roto, una por palabra (más legible que letra por letra en frases largas). */
const Tiras: React.FC<{ texto: string; destacar?: string; tamano: number; retraso: number; semilla: string }> = ({
  texto, destacar, tamano, retraso, semilla,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const juego = useHervor();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 4);
  const forma = useMemo(
    () => palabras.map((p, i) => ({ clip: roto(`${semilla}-t${i}`, 9, dienteDeTira(p.texto)), giro: (random(`${semilla}-tg${i}`) - 0.5) * 6, amarilla: random(`${semilla}-ta${i}`) < 0.18 })),
    [texto, destacar, semilla],
  );
  const sombra = Math.round(tamano * 0.08);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: tamano * 0.14, rowGap: tamano * 0.2 }}>
      {palabras.map((p, i) => {
        const e = entradas[i] ?? retraso;
        const t = frame - e;
        const s = spring({ frame: t, fps, config: { damping: 12, mass: 0.45 } });
        const h = desvio(`${semilla}-t${i}`, juego);
        const f = forma[i] ?? { clip: "", giro: 0, amarilla: false };
        const fondo = p.destacada ? ROJO : f.amarilla ? AMARILLO : PAPEL;
        return (
          <span key={i} style={{ position: "relative", display: "inline-block", opacity: t < 0 ? 0 : 1, transform: `translate(${h.dx}px, ${h.dy}px) rotate(${f.giro + h.giro}deg) scale(${interpolate(s, [0, 1], [1.45, 1])})` }}>
            {/* Sombra dura: una copia negra desplazada (sin desenfoque). */}
            <span aria-hidden="true" style={{ position: "absolute", inset: 0, transform: `translate(${sombra}px, ${sombra}px)`, background: NEGRO, clipPath: f.clip }} />
            <span data-palabra="" style={{ position: "relative", display: "inline-block", padding: `${tamano * 0.1}px ${tamano * 0.22}px ${tamano * 0.04}px`, background: fondo, clipPath: f.clip, fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1.05, letterSpacing: "-0.02em", color: p.destacada ? PAPEL : NEGRO }}>
              {p.texto}
            </span>
            {p.destacada && <Marcador desde={e + 6} />}
          </span>
        );
      })}
    </div>
  );
};

/** Sello de tinta roja con la marca alrededor (SVG textPath) y una estrella al centro; golpea al compás. */
const Sello: React.FC<{ marca: string; en: number; x: number; y: number; tamano?: number }> = ({ marca, en, x, y, tamano = 250 }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < en) return null;
  const s = spring({ frame: frame - en, fps, config: { damping: 14, mass: 0.5 } });
  const corta = marcaCorta(marca).toUpperCase();
  const vuelta = `${corta} ★ ${corta} ★ `;
  return (
    <svg aria-hidden="true" width={tamano} height={tamano} viewBox="0 0 200 200" style={{ position: "absolute", left: x, top: y, transform: `rotate(-14deg) scale(${interpolate(s, [0, 1], [2.2, 1])})`, opacity: Math.min(0.92, s * 2) }}>
      <defs>
        <path id={`sello-${en}`} d="M100 100 m-70 0 a70 70 0 1 1 140 0 a70 70 0 1 1 -140 0" />
      </defs>
      <circle cx={100} cy={100} r={94} fill="none" stroke={ROJO} strokeWidth={7} />
      <circle cx={100} cy={100} r={52} fill="none" stroke={ROJO} strokeWidth={3} />
      <text fill={ROJO} fontFamily={BEBAS} fontSize={vuelta.length > 30 ? 20 : 26} letterSpacing={3}>
        <textPath href={`#sello-${en}`} textLength={430}>{vuelta}</textPath>
      </text>
      <text x={100} y={118} textAnchor="middle" fill={ROJO} fontSize={52}>★</text>
    </svg>
  );
};

/** Foto fotocopiada: recorte rotado con borde roto, en gris y alto contraste, trama de puntos y dos cintas. */
const FotoPegada: React.FC<{ imagen: Imagen }> = ({ imagen }) => {
  const clip = useMemo(() => roto("foto", 3), []);
  const t = encajar(useProporcion(imagen.src), 900, 640); // el recorte toma la forma de la foto, y las cintas lo siguen
  const [izq, arriba] = [530 - t.ancho / 2, 490 - t.alto / 2];
  return (
    <>
      <div style={{ position: "absolute", left: izq, top: arriba, width: t.ancho, height: t.alto, transform: "rotate(-3deg)", clipPath: clip, overflow: "hidden", background: NEGRO }}>
        <Foto imagen={imagen} filtro="grayscale(1) contrast(1.6) brightness(1.05)" caja={t} />
        <AbsoluteFill style={{ backgroundImage: "radial-gradient(circle, rgba(0,0,0,0.35) 1.4px, transparent 1.8px)", backgroundSize: "7px 7px" }} />
        <AbsoluteFill style={{ background: "rgba(255,45,45,0.18)" }} />
      </div>
      <Cinta x={izq - 40} y={arriba - 20} ancho={230} giro={-28} />
      <Cinta x={izq + t.ancho - 160} y={arriba + t.alto - 50} ancho={230} giro={-22} />
    </>
  );
};

/** El contenido de la escena centrado en vertical en el espacio libre (sin huecos arriba o abajo). */
const Centro: React.FC<{ arriba: number; abajo?: number; gap?: number; children: React.ReactNode }> = ({ arriba, abajo = 400, gap = 40, children }) => (
  <div style={{ position: "absolute", top: arriba, bottom: abajo, left: SEGURA.izq, right: SEGURA.izq, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap }}>
    {children}
  </div>
);

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const golpe = alGolpe(usePulso(), 22, 26);
  const efecto = efectoEn(guion, "titulo");
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 600 : 1040, max: 138, min: 62, relacion: 0.9, interlineado: 1.62 });
  return (
    <AbsoluteFill>
      <Fondo semilla="portada" />
      {escena.imagen && <FotoPegada imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 840 : 240} abajo={escena.imagen ? 300 : 400}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={-20} alinear="center"
            tamano={tamanoConEfecto(escena, efecto, ANCHO - 2 * SEGURA.izq, escena.imagen ? 600 : 960, 220, 60)} />
        ) : (
          <Rescate texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={2} semilla="portada" abreYa aire={1} />
        )}
      </Centro>
      <Sello marca={guion.marca} en={golpe} x={ANCHO - 360} y={escena.imagen ? 1530 : 1500} />
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const efecto = efectoEn(guion, "titulo");
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 560 : 860, max: 130, min: 56, relacion: 0.7, interlineado: 1.45 });
  return (
    <AbsoluteFill>
      <Fondo semilla="frase" />
      {escena.imagen && <FotoPegada imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 860 : 300} abajo={escena.imagen ? 300 : 420} gap={28}>
        <Cinta ancho={180} giro={6} />
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={4} alinear="center"
            tamano={tamanoConEfecto(escena, efecto, ANCHO - 2 * SEGURA.izq, escena.imagen ? 560 : 860, 180, 56)} />
        ) : (
          <Tiras texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={4} semilla="frase" />
        )}
      </Centro>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const cifra = efectoEn(guion, "cifra");
  const frame = useCurrentFrame();
  const llega = alGolpe(usePulso(), 24, 28);
  const avance = interpolate(frame, [2, llega], [0, 1], { ...limitar, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const cuenta = contarHasta(avance, escena);
  const digitos = Math.max(2, largoNumero(escena));
  const tamNumero = Math.min(escena.imagen ? 260 : 420, Math.round(860 / (0.82 * digitos)));
  // Temblor del golpe: 6 cuadros de translate.
  const t = frame - llega;
  const temblor = t >= 0 && t < 6 ? (t % 2 === 0 ? 1 : -1) * (6 - t) * 2 : 0;
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 300 : 440, max: 96, min: 48, relacion: 0.7, interlineado: 1.45 });
  return (
    <AbsoluteFill style={{ transform: `translate(${temblor}px, ${-temblor / 2}px)` }}>
      <Fondo semilla="dato" />
      {escena.imagen && <FotoPegada imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 840 : 280} abajo={escena.imagen ? 300 : 400} gap={34}>
        {/* Cada cifra es un recorte: la clave es su posición, así el papel no cambia mientras cuenta. */}
        {cifra ? (
          <TituloConEfecto texto={cifra === "peluche" ? contarHasta(1, escena) : cuenta} efecto={cifra} retraso={0} numero alinear="center"
            tamano={tamanoConEfecto(contarHasta(1, escena), cifra, ANCHO - 2 * SEGURA.izq, 460, escena.imagen ? 270 : 430, 110)} />
        ) : (
          <Rescate texto={cuenta} tamano={tamNumero} retraso={-20} semilla="dato-num" />
        )}
        {escena.unidad && (
          <Cinta ancho={160} giro={-5}>
            <span style={{ fontSize: 84, letterSpacing: "0.06em" }}>{escena.unidad.toUpperCase()}</span>
          </Cinta>
        )}
        <Tiras texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={llega} semilla="dato" />
      </Centro>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const tamMarca = tamanoQueEntra(guion.marca, { ancho: ANCHO - 2 * SEGURA.izq, alto: 220, max: 150, min: 70, relacion: 0.82 });
  const cierre = efectoEn(guion, "cierre");
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 420, max: 112, min: 52, relacion: 0.7, interlineado: 1.45 });
  return (
    <AbsoluteFill>
      <Fondo semilla="cierre" />
      <Centro arriba={260} abajo={640} gap={70}>
        {cierre ? (
          <TituloConEfecto texto={guion.marca} efecto={cierre} retraso={-20} alinear="center"
            tamano={tamanoConEfecto(guion.marca, cierre, ANCHO - 2 * SEGURA.izq, 280, 250, 80)} />
        ) : (
          <Rescate texto={guion.marca} tamano={tamMarca} retraso={0} semilla="marca" abreYa />
        )}
        <Tiras texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} tamano={tamano} retraso={10} semilla="cierre" />
      </Centro>
      <Sello marca={guion.marca} en={alGolpe(usePulso(), 26, 30)} x={ANCHO - 380} y={1180} tamano={250} />
      <div style={{ position: "absolute", top: 1440, left: SEGURA.izq, fontFamily: MONO, fontSize: 28, letterSpacing: "0.12em", color: "rgba(243,238,226,0.85)", opacity: pie }}>
        {guion.atribucion}
      </div>
      {credito && (
        <div style={{ position: "absolute", top: 1490, left: SEGURA.izq, right: SEGURA.der, fontFamily: MONO, fontSize: 24, letterSpacing: "0.08em", color: "rgba(243,238,226,0.85)", opacity: pie }}>
          {credito}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const EscenaZine: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
