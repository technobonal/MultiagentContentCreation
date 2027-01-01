// E9 · Estilo «Garabato naif»: dibujo a mano en un cuaderno (lenguaje gráfico original, sin personajes de terceros).
// Mundo propio: hoja cuadriculada MANDARINA saturada (nada de blanco ni beige de fondo) con espiral arriba; garabatos
// de marcador blanco, negro, celeste y rosa (estrellas, espirales, soles, corazones, flechas, rulos) que se dibujan
// solos y después «hierven»: el temblor de la animación hecha a mano (3 versiones del trazo alternadas cada 3 cuadros).
// Las palabras se ESCRIBEN de izquierda a derecha con letra de pincel (Caveat Brush, OFL); lo destacado lleva
// resaltador amarillo pintado de un trazo y un subrayado ondulado.
// Regla de rapidez (catalogo.ts): trazos SVG precalculados (semilla fija), revelado con clip-path y dashoffset, el
// hervor solo elige otra versión precalculada; fondo estático. Sin blur, sin drop-shadow, sin mezclas.
//   · Portada: el titular se escribe al compás; flecha garabateada y estrella que aparece en el golpe.
//   · Dato: la cifra gigante dentro de un círculo garabateado dos veces, rayos al golpe y la unidad en un pósit.
//   · Frase: las palabras se escriben; lo destacado resaltado y subrayado.
//   · Cierre: la marca escrita grande con estrellitas, el CTA y la atribución en una etiqueta. Sin textos fijos.
import React, { useMemo } from "react";
import { AbsoluteFill, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { encajar, Foto, useProporcion } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { MONO, PINCEL } from "../comun/fuentes";
import { contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const MANDARINA = "#FF6A3D";
const TINTA = "#17121F";
const BLANCO = "#FFFFFF";
const AMARILLO = "#FFE14D";
const CELESTE = "#6FE3FF";
const ROSA = "#FF3D9A";
const ANCHO = 1080;
const SEGURA = { izq: 80, der: 140 };

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

type Punto = readonly [number, number];
type Trazo = Punto[];

/** Hervor: qué versión del trazo se muestra (cambia cada 3 cuadros, 3 versiones). */
const useHervor = (): number => Math.floor(useCurrentFrame() / 3) % 3;

/** Un trazo suave que pasa por los puntos (cuadráticas por los puntos medios), con temblor de mano por semilla. */
function trazoSuave(puntos: Trazo, semilla: string, temblor: number): string {
  const p = puntos.map(([x, y], i) => [x + (random(`${semilla}-x${i}`) - 0.5) * temblor, y + (random(`${semilla}-y${i}`) - 0.5) * temblor] as const);
  if (p.length < 2) return "";
  let d = `M${p[0]![0].toFixed(1)} ${p[0]![1].toFixed(1)}`;
  for (let i = 1; i < p.length - 1; i++) {
    const mx = (p[i]![0] + p[i + 1]![0]) / 2;
    const my = (p[i]![1] + p[i + 1]![1]) / 2;
    d += ` Q${p[i]![0].toFixed(1)} ${p[i]![1].toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)}`;
  }
  const u = p[p.length - 1]!;
  return `${d} L${u[0].toFixed(1)} ${u[1].toFixed(1)}`;
}

// Formas en un cuadro de 100×100 centrado en 0 (listas de trazos).
const circulo = (r: number, n = 22, vueltas = 1.08): Trazo => Array.from({ length: Math.round(n * vueltas) + 1 }, (_, i) => {
  const a = (i / n) * Math.PI * 2 - Math.PI / 2;
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
});
const FORMAS: Record<string, Trazo[]> = {
  estrella: [Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 === 0 ? 48 : 20;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  })],
  espiral: [Array.from({ length: 40 }, (_, i) => {
    const a = i * 0.42;
    const r = 3 + i * 1.15;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  })],
  sol: [circulo(22), ...Array.from({ length: 8 }, (_, i) => {
    const a = (i / 8) * Math.PI * 2;
    return [[Math.cos(a) * 32, Math.sin(a) * 32], [Math.cos(a) * 48, Math.sin(a) * 48]] as Trazo;
  })],
  corazon: [Array.from({ length: 25 }, (_, i) => {
    const t = (i / 24) * Math.PI * 2;
    return [16 * Math.pow(Math.sin(t), 3) * 2.8, -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 2.8] as const;
  })],
  rulo: [Array.from({ length: 30 }, (_, i) => {
    const t = i / 29;
    const a = t * Math.PI * 6;
    return [-48 + t * 96 + Math.cos(a) * 10, Math.sin(a) * 14] as const;
  })],
  flecha: [
    Array.from({ length: 12 }, (_, i) => {
      const t = i / 11;
      return [-48 + t * 92, Math.sin(t * Math.PI) * -26] as const;
    }),
    [[26, -12], [44, 0], [28, 14]],
  ],
};

type Doodle = { forma: keyof typeof FORMAS; x: number; y: number; escala: number; giro: number; color: string; grosor?: number };

/** Garabato que se dibuja (dashoffset) desde `desde` y después hierve. */
const Garabato: React.FC<Doodle & { desde: number; semilla: string; dura?: number }> = ({ forma, x, y, escala, giro, color, grosor = 11, desde, semilla, dura = 14 }) => {
  const frame = useCurrentFrame();
  const juego = useHervor();
  const versiones = useMemo(() => [0, 1, 2].map((v) => (FORMAS[forma] ?? []).map((t, k) => trazoSuave(t, `${semilla}-${k}-${v}`, 5))), [forma, semilla]);
  if (frame < desde) return null;
  const avance = interpolate(frame, [desde, desde + dura], [1, 0], limitar);
  const tam = 100 * escala;
  return (
    <svg aria-hidden="true" width={tam} height={tam} viewBox="-55 -55 110 110" style={{ position: "absolute", left: x - tam / 2, top: y - tam / 2, transform: `rotate(${giro}deg)`, overflow: "visible" }}>
      {(versiones[juego] ?? []).map((d, k) => (
        <path key={k} d={d} fill="none" stroke={color} strokeWidth={grosor / escala} strokeLinecap="round" strokeLinejoin="round" pathLength={1} strokeDasharray={1} strokeDashoffset={avance} />
      ))}
    </svg>
  );
};

// Los de abajo van desde y=1535: el texto llega hasta y=1540 en las escenas con foto.
const DOODLES: Doodle[] = [
  { forma: "estrella", x: 150, y: 250, escala: 1.9, giro: -12, color: BLANCO },
  { forma: "espiral", x: 940, y: 290, escala: 1.6, giro: 0, color: TINTA },
  { forma: "rulo", x: 540, y: 190, escala: 2, giro: 3, color: ROSA },
  { forma: "corazon", x: 770, y: 1740, escala: 1.4, giro: 14, color: ROSA },
  { forma: "sol", x: 150, y: 1650, escala: 2.1, giro: 0, color: AMARILLO },
  { forma: "rulo", x: 500, y: 1660, escala: 3.4, giro: -4, color: CELESTE },
  { forma: "estrella", x: 930, y: 1620, escala: 1.3, giro: 20, color: TINTA },
];

/** Hoja de cuaderno: cuadrícula sobre mandarina, espiral arriba y garabatos en los bordes. */
const Fondo: React.FC<{ semilla: string }> = ({ semilla }) => (
  <AbsoluteFill style={{ background: `radial-gradient(110% 80% at 50% 45%, #FF7B4F, ${MANDARINA} 55%, #F04A22)` }}>
    <AbsoluteFill style={{ backgroundImage: "linear-gradient(rgba(255,255,255,0.22) 2px, transparent 2px), linear-gradient(90deg, rgba(255,255,255,0.22) 2px, transparent 2px)", backgroundSize: "60px 60px", backgroundPosition: "30px 10px" }} />
    {/* Espiral del cuaderno: agujeros y aros. */}
    {Array.from({ length: 13 }, (_, i) => (
      <React.Fragment key={i}>
        <div style={{ position: "absolute", left: 40 + i * 80, top: 58, width: 26, height: 26, borderRadius: "50%", background: "#8A2A10" }} />
        <div style={{ position: "absolute", left: 46 + i * 80, top: -14, width: 14, height: 84, borderRadius: 8, background: `linear-gradient(90deg, #5B5560, #E6E2EA 45%, #8D8794)` }} />
      </React.Fragment>
    ))}
    {DOODLES.map((d, i) => <Garabato key={i} {...d} desde={i * 3} semilla={`${semilla}-d${i}`} />)}
  </AbsoluteFill>
);

/** Como tamanoQueEntra, pero la palabra más larga entra en una línea (letra de pincel, angosta). */
function tamanoPincel(texto: Parameters<typeof tamanoQueEntra>[0], opciones: Parameters<typeof tamanoQueEntra>[1]): number {
  return tamanoQueEntra(texto, { ...opciones, anchoLetra: 0.46 });
}

/** Subrayado ondulado que se dibuja bajo lo destacado. */
const Onda: React.FC<{ desde: number; color: string; semilla: string }> = ({ desde, color, semilla }) => {
  const frame = useCurrentFrame();
  const juego = useHervor();
  const versiones = useMemo(() => [0, 1, 2].map((v) => trazoSuave(Array.from({ length: 14 }, (_, i) => [i * (200 / 13), 10 + Math.sin(i * 1.3) * 7] as const), `${semilla}-${v}`, 3)), [semilla]);
  if (frame < desde) return null;
  return (
    <svg aria-hidden="true" viewBox="0 0 200 20" preserveAspectRatio="none" style={{ position: "absolute", left: "-4%", width: "108%", bottom: "-0.12em", height: "0.28em", overflow: "visible" }}>
      <path d={versiones[juego]} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} strokeDasharray={1} strokeDashoffset={interpolate(frame, [desde, desde + 8], [1, 0], limitar)} />
    </svg>
  );
};

/** Palabras que se escriben de izquierda a derecha al compás; lo destacado con resaltador y subrayado. */
const Escritura: React.FC<{ texto: string; destacar?: string; tamano: number; retraso: number; semilla: string; color?: string; abreYa?: boolean }> = ({
  texto, destacar, tamano, retraso, semilla, color = TINTA, abreYa = false,
}) => {
  const frame = useCurrentFrame();
  const juego = useHervor();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 4);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  const giros = useMemo(() => palabras.map((_, i) => [0, 1, 2].map((v) => (random(`${semilla}-g${i}-${v}`) - 0.5) * 2.4)), [texto, destacar, semilla]);
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "baseline", columnGap: tamano * 0.26, rowGap: tamano * 0.06 }}>
      {palabras.map((p, i) => {
        const e = entradas[i] ?? retraso;
        const t = frame - e;
        // Rápida a propósito: la escena reserva ~8-15 cuadros por palabra (sincronia.cuadrosMinimos).
        const dura = Math.min(9, 3 + p.texto.length * 0.5);
        const escrito = interpolate(t, [0, dura], [0, 100], limitar);
        const resaltado = p.destacada ? interpolate(t, [dura, dura + 6], [0, 1], limitar) : 0;
        return (
          <span key={i} style={{ position: "relative", display: "inline-block", transform: `rotate(${giros[i]?.[juego] ?? 0}deg)` }}>
            {p.destacada && (
              <span aria-hidden="true" style={{ position: "absolute", left: "-6%", right: "-6%", top: "22%", bottom: "4%", background: AMARILLO, borderRadius: "40% 12% 38% 14% / 30% 40% 22% 36%", transform: `scaleX(${resaltado}) rotate(-1.5deg)`, transformOrigin: "0% 50%" }} />
            )}
            <span data-palabra="" style={{ position: "relative", display: "inline-block", fontFamily: PINCEL, fontSize: tamano, lineHeight: 1.08, color, clipPath: `inset(-30% ${100 - escrito}% -30% -10%)`, visibility: t < 0 ? "hidden" : "visible" }}>
              {p.texto}
            </span>
            {p.destacada && <Onda desde={e + Math.round(dura) + 4} color={p.destacada && color === TINTA ? BLANCO : TINTA} semilla={`${semilla}-o${i}`} />}
          </span>
        );
      })}
    </div>
  );
};

/** Pósit amarillo con la unidad, pegado con un pedacito de cinta. */
const Posit: React.FC<{ children: React.ReactNode; escala: number }> = ({ children, escala }) => (
  <div style={{ position: "relative", padding: "18px 44px 10px", background: AMARILLO, transform: `rotate(-4deg) scale(${escala})`, boxShadow: `8px 10px 0 ${TINTA}`, fontFamily: PINCEL, fontSize: 92, lineHeight: 1, color: TINTA }}>
    <div style={{ position: "absolute", left: "50%", top: -18, width: 110, height: 34, marginLeft: -55, background: "rgba(255,255,255,0.7)", transform: "rotate(3deg)" }} />
    {children}
  </div>
);

/** Rectángulo a mano: varios puntos por lado (así el suavizado no redondea las esquinas) y un poco de sobretrazo. */
function contornoRecto(ancho: number, alto: number): Trazo {
  const lado = (x0: number, y0: number, x1: number, y1: number): Trazo => Array.from({ length: 6 }, (_, i) => [x0 + ((x1 - x0) * i) / 6, y0 + ((y1 - y0) * i) / 6] as const);
  return [...lado(0, 0, ancho, 0), ...lado(ancho, 0, ancho, alto), ...lado(ancho, alto, 0, alto), ...lado(0, alto, 0, 0), [0, 0], [ancho * 0.12, -4]];
}

/** Foto pegada en la hoja: marco blanco, contorno garabateado y un corazón al costado. */
const FotoDibujada: React.FC<{ imagen: Imagen }> = ({ imagen }) => {
  const juego = useHervor();
  const marcos = useMemo(() => [0, 1, 2].map((v) => trazoSuave(contornoRecto(452, 312), `marco-${v}`, 8)), []);
  const t = encajar(useProporcion(imagen.src), 828, 568); // el marco toma la forma de la foto
  const [ancho, alto] = [t.ancho + 32, t.alto + 32];
  return (
    <div style={{ position: "absolute", left: 540 - ancho / 2, top: 490 - alto / 2, width: ancho, height: alto, padding: 16, background: BLANCO, transform: "rotate(-2deg)", boxShadow: `12px 14px 0 ${TINTA}` }}>
      <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
        <Foto imagen={imagen} filtro="saturate(1.2)" caja={t} />
      </div>
      <svg aria-hidden="true" viewBox="0 0 452 312" preserveAspectRatio="none" style={{ position: "absolute", inset: -10, width: "calc(100% + 20px)", height: "calc(100% + 20px)", overflow: "visible" }}>
        <path d={marcos[juego]} fill="none" stroke={TINTA} strokeWidth={6} strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
};

const Centro: React.FC<{ arriba: number; abajo?: number; gap?: number; children: React.ReactNode }> = ({ arriba, abajo = 400, gap = 40, children }) => (
  <div style={{ position: "absolute", top: arriba, bottom: abajo, left: SEGURA.izq, right: SEGURA.izq, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap }}>
    {children}
  </div>
);

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const efecto = efectoEn(guion, "titulo");
  const golpe = alGolpe(usePulso(), 22, 26);
  const tamano = tamanoPincel(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 520 : 960, max: 220, min: 80, relacion: 0.5, interlineado: 1.15 });
  return (
    <AbsoluteFill>
      <Fondo semilla="portada" />
      {escena.imagen && <FotoDibujada imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 840 : 300} abajo={escena.imagen ? 380 : 500}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={-20} alinear="center" fondo={MANDARINA}
            tamano={tamanoConEfecto(escena, efecto, ANCHO - 2 * SEGURA.izq, escena.imagen ? 520 : 900, 210, 60)} />
        ) : (
          <Escritura texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={2} semilla="portada" abreYa />
        )}
      </Centro>
      <Garabato forma="flecha" x={escena.imagen ? 940 : 930} y={escena.imagen ? 880 : 1420} escala={2} giro={-130} color={BLANCO} grosor={9} desde={golpe - 6} semilla="portada-flecha" />
      {/* Arriba del texto, entre el rulo y la espiral: a un costado pisaba el titular ancho. */}
      <Garabato forma="estrella" x={escena.imagen ? 130 : 740} y={escena.imagen ? 880 : 320} escala={1.6} giro={8} color={AMARILLO} grosor={9} desde={golpe} semilla="portada-estrella" dura={8} />
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const efecto = efectoEn(guion, "titulo");
  const tamano = tamanoPincel(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 520 : 920, max: 190, min: 72, relacion: 0.5, interlineado: 1.15 });
  return (
    <AbsoluteFill>
      <Fondo semilla="frase" />
      {escena.imagen && <FotoDibujada imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 840 : 300} abajo={escena.imagen ? 380 : 500}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={4} alinear="center" fondo={MANDARINA}
            tamano={tamanoConEfecto(escena, efecto, ANCHO - 2 * SEGURA.izq, escena.imagen ? 520 : 860, 180, 56)} />
        ) : (
          <Escritura texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={4} semilla="frase" />
        )}
      </Centro>
    </AbsoluteFill>
  );
};

/** Círculo garabateado dos veces alrededor de la cifra (se dibuja y hierve). */
const CirculoGarabato: React.FC<{ desde: number; ancho: number; alto: number }> = ({ desde, ancho, alto }) => {
  const frame = useCurrentFrame();
  const juego = useHervor();
  const versiones = useMemo(() => [0, 1, 2].map((v) => trazoSuave(Array.from({ length: 40 }, (_, i) => {
    const a = (i / 20) * Math.PI * 2 - Math.PI * 0.6;
    const r = 1 + (i / 40) * 0.08;
    return [Math.cos(a) * 50 * r, Math.sin(a) * 50 * r] as const;
  }), `circ-${v}`, 4)), []);
  if (frame < desde) return null;
  return (
    <svg aria-hidden="true" viewBox="-60 -60 120 120" preserveAspectRatio="none" style={{ position: "absolute", left: "50%", top: "50%", width: ancho, height: alto, marginLeft: -ancho / 2, marginTop: -alto / 2, overflow: "visible", pointerEvents: "none" }}>
      <path d={versiones[juego]} fill="none" stroke={BLANCO} strokeWidth={9} strokeLinecap="round" vectorEffect="non-scaling-stroke" pathLength={1} strokeDasharray={1} strokeDashoffset={interpolate(frame, [desde, desde + 14], [1, 0], limitar)} />
    </svg>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const llega = alGolpe(usePulso(), 24, 28);
  const avance = interpolate(frame, [2, llega], [0, 1], { ...limitar, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const cuenta = contarHasta(avance, escena);
  const digitos = Math.max(2, largoNumero(escena));
  const cifra = efectoEn(guion, "cifra");
  const tamNumero = cifra
    ? tamanoConEfecto(contarHasta(1, escena), cifra, 640, 460, escena.imagen ? 250 : 430, 110)
    : Math.min(escena.imagen ? 250 : 460, Math.round(760 / (0.5 * digitos)));
  const golpe = spring({ frame: frame - llega, fps, config: { damping: 9, mass: 0.5 } });
  const latido = frame >= llega ? interpolate(golpe, [0, 1], [1.2, 1]) : 1;
  const tamano = tamanoPincel(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 250 : 420, max: 130, min: 56, relacion: 0.5, interlineado: 1.15 });
  return (
    <AbsoluteFill>
      <Fondo semilla="dato" />
      {escena.imagen && <FotoDibujada imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 870 : 280} abajo={escena.imagen ? 330 : 440} gap={30}>
        <div style={{ position: "relative", transform: `scale(${latido})` }}>
          {cifra ? (
            <TituloConEfecto texto={cifra === "peluche" ? contarHasta(1, escena) : cuenta} efecto={cifra} retraso={0} numero tamano={tamNumero}
              alinear="center" fondo={MANDARINA} />
          ) : (
            <span data-palabra="" style={{ position: "relative", fontFamily: PINCEL, fontSize: tamNumero, lineHeight: 1, color: BLANCO, textShadow: `8px 8px 0 ${TINTA}` }}>{cuenta}</span>
          )}
          <CirculoGarabato desde={4} ancho={cifra ? 880 : tamNumero * (0.5 * digitos + 0.7)} alto={tamNumero * (cifra ? 1.35 : 1.25)} />
        </div>
        {escena.unidad && <Posit escala={frame >= llega ? interpolate(golpe, [0, 1], [0.3, 1]) : 0}>{escena.unidad}</Posit>}
        {/* La frase se escribe mientras la cifra cuenta: después del golpe no alcanzaba a terminar (run_f07d1538). */}
        <Escritura texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={10} semilla="dato" />
      </Centro>
      {frame >= llega && <Rayos en={llega} y={escena.imagen ? 1000 : 560} />}
    </AbsoluteFill>
  );
};

/** Rayitos de «¡ta-dá!» alrededor de la cifra al golpe (líneas cortas que se dibujan). */
const Rayos: React.FC<{ en: number; y: number }> = ({ en, y }) => {
  const frame = useCurrentFrame();
  const juego = useHervor();
  const t = frame - en;
  const largo = interpolate(t, [0, 6], [0, 1], limitar);
  const lados = [[-1, -1], [-1, 0], [-1, 1], [1, -1], [1, 0], [1, 1]] as const;
  return (
    <svg aria-hidden="true" width={ANCHO} height={600} viewBox={`0 0 ${ANCHO} 600`} style={{ position: "absolute", left: 0, top: y - 300 }}>
      {lados.map(([sx, sy], i) => {
        const x0 = ANCHO / 2 + sx * 390 + juego * 2;
        const y0 = 300 + sy * 150;
        return <line key={i} x1={x0} y1={y0} x2={x0 + sx * 70 * largo} y2={y0 + sy * 50 * largo} stroke={i % 2 ? AMARILLO : BLANCO} strokeWidth={10} strokeLinecap="round" />;
      })}
    </svg>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const cierre = efectoEn(guion, "cierre");
  const tamMarca = tamanoPincel(guion.marca, { ancho: ANCHO - 2 * SEGURA.izq, alto: 300, max: 260, min: 90, relacion: 0.5 });
  const tamano = tamanoPincel(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 420, max: 150, min: 70, relacion: 0.5, interlineado: 1.15 });
  return (
    <AbsoluteFill>
      <Fondo semilla="cierre" />
      <Centro arriba={280} abajo={640} gap={50}>
        {cierre ? (
          <TituloConEfecto texto={guion.marca} efecto={cierre} retraso={-20} alinear="center" fondo={MANDARINA}
            tamano={tamanoConEfecto(guion.marca, cierre, ANCHO - 2 * SEGURA.izq, 300, 270, 80)} />
        ) : (
          <Escritura texto={guion.marca} tamano={tamMarca} retraso={0} semilla="marca" color={BLANCO} abreYa />
        )}
        <Escritura texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} tamano={tamano} retraso={10} semilla="cierre" />
      </Centro>
      <Garabato forma="estrella" x={740} y={320} escala={1.2} giro={-10} color={AMARILLO} grosor={9} desde={14} semilla="cierre-e1" dura={8} />
      <Garabato forma="corazon" x={150} y={1150} escala={1.1} giro={-12} color={ROSA} grosor={9} desde={20} semilla="cierre-e2" dura={10} />
      {/* Etiqueta pegada: la atribución se lee sobre la cuadrícula. */}
      <div style={{ position: "absolute", top: 1320, left: SEGURA.izq, right: SEGURA.der, padding: "16px 24px", background: BLANCO, transform: "rotate(-1.5deg)", boxShadow: `8px 8px 0 ${TINTA}`, fontFamily: MONO, color: TINTA, opacity: pie }}>
        <div style={{ fontSize: 28, letterSpacing: "0.1em" }}>{guion.atribucion}</div>
        {credito && <div style={{ marginTop: 8, fontSize: 24, letterSpacing: "0.06em" }}>{credito}</div>}
      </div>
    </AbsoluteFill>
  );
};

export const EscenaGarabato: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
