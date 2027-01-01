// E3 · Estilo «Shōnen»: lenguaje visual de manga de acción, original (sin personajes ni obras de terceros).
// Mundo propio (v2, pedido de Frank: «más explosivo, más manga»): un estallido amarillo → naranja → rojo → negro detrás
// del texto, tinta negra, texto blanco con contorno y sombra dura, acento amarillo; Bebas Neue (OFL) condensada.
// Regla de rapidez (catalogo.ts): líneas de concentración = UN <path> precalculado; trama = degradado estático;
// el «hervor» de las líneas alterna 3 juegos cada 3 cuadros (no se recalcula nada); el temblor es un translate.
// El único filtro es gris + contraste sobre la foto (matriz de color, barata: nada de blur ni sombras).
//   · Portada: las palabras caen de golpe al compás sobre líneas de concentración; «¡ZAS!» en el impacto.
//   · Dato: banda negra en diagonal, el número cuenta y en el golpe: cuadro de impacto, temblor y «¡BAM!».
//   · Frase: recuadro de narración amarillo con las palabras que caen; la destacada en rojo.
//   · Cierre: la marca con trazo de pincel amarillo, el CTA en un globo y «►►►» (símbolo: el guion no trae idioma).
import React, { useMemo } from "react";
import { AbsoluteFill, Easing, interpolate, random, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Foto } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { BEBAS, INTER, MONO } from "../comun/fuentes";
import { marcaCorta, contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const PAPEL = "#FFFDF5";
const TINTA = "#111111";
const ROJO = "#E8202A";
const AMARILLO = "#FFE600";
const NARANJA = "#FF7A00";
const GRIS = "rgba(255,253,245,0.82)"; // créditos sobre el borde oscuro del estallido
const ANCHO = 1080;
const ALTO = 1920;
const SEGURA = { izq: 90, der: 150 };
// Con foto, la foto ocupa una viñeta inclinada arriba y todo el texto baja esta cantidad.
const BAJA_CON_FOTO = 380;

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Trama (screentone): puntos con un degradado repetido; estático, Chrome lo pinta una vez por escena.
// Tipo propio (no React.CSSProperties): el frontend compila este archivo con su propia copia de csstype.
const trama = (color: string, paso = 14, radio = 2.4): { backgroundImage: string; backgroundSize: string } => ({
  backgroundImage: `radial-gradient(circle, ${color} ${radio}px, transparent ${radio + 0.6}px)`,
  backgroundSize: `${paso}px ${paso}px`,
});

/** Rayos de concentración (triángulos finos desde el borde hacia el centro), todos en un solo `d`. */
function rayos(semilla: string, cx: number, cy: number, cantidad = 110): string {
  const partes: string[] = [];
  for (let i = 0; i < cantidad; i++) {
    const a = ((i + random(`${semilla}a${i}`) * 0.8) / cantidad) * Math.PI * 2;
    const ancho = 0.004 + random(`${semilla}w${i}`) * 0.014;
    const interior = 430 + random(`${semilla}r${i}`) * 260;
    const x = cx + Math.cos(a) * interior;
    const y = cy + Math.sin(a) * interior;
    const x1 = cx + Math.cos(a - ancho) * 1700;
    const y1 = cy + Math.sin(a - ancho) * 1700;
    const x2 = cx + Math.cos(a + ancho) * 1700;
    const y2 = cy + Math.sin(a + ancho) * 1700;
    partes.push(`M${x.toFixed(1)} ${y.toFixed(1)}L${x1.toFixed(1)} ${y1.toFixed(1)}L${x2.toFixed(1)} ${y2.toFixed(1)}Z`);
  }
  return partes.join("");
}

/** Líneas de concentración que «hierven» como en el manga animado: 3 juegos fijos que se turnan cada 3 cuadros. */
const Concentracion: React.FC<{ cx: number; cy: number; color?: string; opacidad?: number }> = ({ cx, cy, color = TINTA, opacidad = 1 }) => {
  const frame = useCurrentFrame();
  const juegos = useMemo(() => [0, 1, 2].map((k) => rayos(`c${k}`, cx, cy)), [cx, cy]);
  return (
    <svg aria-hidden="true" width={ANCHO} height={ALTO} style={{ position: "absolute", inset: 0, opacity: opacidad }}>
      <path d={juegos[Math.floor(frame / 3) % 3]} fill={color} />
    </svg>
  );
};

/** Estallido: degradado radial estático centrado en el texto (amarillo caliente → rojo → casi negro en los bordes). */
const estallido = (cy: number): string =>
  `radial-gradient(circle at 50% ${cy}px, ${AMARILLO} 0, #FFB800 12%, ${NARANJA} 28%, ${ROJO} 50%, #7A0010 76%, #1A0006 100%)`;

/** Fondo: el estallido con trama en dos esquinas; con foto, una viñeta inclinada arriba (gris, contraste y velo rojo). */
const Fondo: React.FC<{ imagen?: Imagen; cy?: number }> = ({ imagen, cy = 900 }) => (
  <AbsoluteFill style={{ background: estallido(cy), overflow: "hidden" }}>
    <AbsoluteFill style={{ ...trama("rgba(17,17,17,0.4)", 16, 3), clipPath: "polygon(0 68%, 48% 100%, 0 100%)" }} />
    <AbsoluteFill style={{ ...trama("rgba(17,17,17,0.4)", 16, 3), clipPath: "polygon(100% 0, 100% 30%, 60% 0)" }} />
    {imagen && (
      <>
        <AbsoluteFill style={{ clipPath: "polygon(0 0, 100% 0, 100% 31%, 0 39%)" }}>
          {/* La viñeta es un trozo de la pantalla: la foto entera va en la parte que no corta la diagonal. */}
          <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: "39%", overflow: "hidden" }}>
            <Foto imagen={imagen} filtro="grayscale(1) contrast(1.3)" siempreEntera centrada zona={{ x: 0, y: 0, ancho: ANCHO, alto: Math.round(ALTO * 0.31) }} />
          </div>
          <AbsoluteFill style={{ background: "rgba(232,32,42,0.3)" }} />
          <AbsoluteFill style={trama("rgba(17,17,17,0.3)", 10, 1.8)} />
        </AbsoluteFill>
        {/* Borde de la viñeta: una barra negra sobre el corte diagonal. */}
        <svg aria-hidden="true" width={ANCHO} height={ALTO} style={{ position: "absolute", inset: 0 }}>
          <line x1={0} y1={ALTO * 0.39} x2={ANCHO} y2={ALTO * 0.31} stroke={TINTA} strokeWidth={22} />
          <line x1={0} y1={ALTO * 0.39} x2={ANCHO} y2={ALTO * 0.31} stroke={AMARILLO} strokeWidth={8} />
        </svg>
      </>
    )}
  </AbsoluteFill>
);

const Marca: React.FC<{ texto: string }> = ({ texto }) => (
  <div style={{ position: "absolute", top: 110, left: SEGURA.izq, display: "flex", alignItems: "center", gap: 14 }}>
    <span style={{ background: TINTA, color: AMARILLO, fontFamily: BEBAS, fontSize: 40, letterSpacing: "0.12em", padding: "4px 16px 0" }}>
      {marcaCorta(texto).toUpperCase()}
    </span>
    <span style={{ width: 54, height: 8, background: TINTA }} />
  </div>
);

/** Cuadro de impacto: 2 cuadros en negativo (negro con rayos blancos), el corte clásico del golpe. */
const Impacto: React.FC<{ en: number }> = ({ en }) => {
  const frame = useCurrentFrame();
  if (frame < en || frame >= en + 2) return null;
  return (
    <AbsoluteFill style={{ background: TINTA }}>
      <Concentracion cx={ANCHO / 2} cy={ALTO * 0.42} color={AMARILLO} />
    </AbsoluteFill>
  );
};

/** Temblor de cámara tras el golpe: 8 cuadros que se apagan (solo translate). */
function useTemblor(en: number, fuerza = 26): string {
  const frame = useCurrentFrame();
  const t = frame - en;
  if (t < 0 || t >= 8) return "none";
  const k = fuerza * (1 - t / 8);
  return `translate(${((random(`tx${t}`) - 0.5) * 2 * k).toFixed(1)}px, ${((random(`ty${t}`) - 0.5) * 2 * k).toFixed(1)}px)`;
}

/** Onomatopeya: rojo con contorno negro y sombra dura (una copia desplazada, sin `text-shadow`), entra con resorte. */
const Onomatopeya: React.FC<{ texto: string; en: number; x: number; y: number; giro?: number; tamano?: number }> = ({
  texto, en, x, y, giro = -9, tamano = 210,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  if (frame < en) return null;
  const s = spring({ frame: frame - en, fps, config: { damping: 7, mass: 0.5 } });
  const base: React.CSSProperties = { fontFamily: BEBAS, fontSize: tamano, lineHeight: 1, letterSpacing: "0.02em", whiteSpace: "nowrap" };
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: x, top: y, transform: `rotate(${giro}deg) skewX(-8deg) scale(${interpolate(s, [0, 1], [2.2, 1])})`, transformOrigin: "center", opacity: Math.min(1, s * 3) }}>
      <div style={{ ...base, position: "absolute", left: 12, top: 12, color: TINTA }}>{texto}</div>
      <div style={{ ...base, position: "relative", color: AMARILLO, WebkitTextStroke: `6px ${TINTA}` }}>{texto}</div>
    </div>
  );
};

/**
 * Palabras que caen de golpe (de grandes a su tamaño, con un giro leve alternado). Con `contorno` (sobre el estallido):
 * blanco con contorno negro y sombra dura sin desenfoque, la destacada en amarillo. Sin él (sobre el recuadro
 * amarillo): tinta, la destacada en rojo.
 */
const Golpes: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number; abreYa?: boolean; contorno?: boolean; centrado?: boolean }> = ({
  texto, destacar, retraso, tamano, abreYa = false, contorno = true, centrado = false,
}) => {
  const trazo = Math.max(4, Math.round(tamano * 0.035));
  const sombra = Math.round(tamano * 0.05);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 4);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: centrado ? "center" : "flex-start", columnGap: tamano * 0.22, rowGap: 0 }}>
      {palabras.map((p, i) => {
        const s = spring({ frame: frame - (entradas[i] ?? retraso), fps, config: { damping: 12, mass: 0.45 } });
        const giro = (i % 2 === 0 ? -1 : 1) * 2.5 * (1 - Math.min(1, s));
        return (
          <span
            key={i}
            data-palabra=""
            style={{
              display: "inline-block", fontFamily: BEBAS, fontSize: tamano, lineHeight: 0.94, letterSpacing: "0.01em",
              textTransform: "uppercase", opacity: Math.min(1, s * 4),
              ...(contorno
                ? { color: p.destacada ? AMARILLO : PAPEL, WebkitTextStroke: `${trazo}px ${TINTA}`, textShadow: `${sombra}px ${sombra}px 0 ${TINTA}` }
                : { color: p.destacada ? ROJO : TINTA }),
              transform: `scale(${interpolate(s, [0, 1], [1.7, 1])}) rotate(${giro}deg)`,
            }}
          >
            {p.texto}
          </span>
        );
      })}
    </div>
  );
};

/** Globo de diálogo: caja blanca de borde grueso con su colita (SVG estático); aparece con un pop. */
const Globo: React.FC<{ children: React.ReactNode; top: number; en: number; colaIzq?: boolean }> = ({ children, top, en, colaIzq = true }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const s = spring({ frame: frame - en, fps, config: { damping: 11, mass: 0.5 } });
  return (
    <div style={{ position: "absolute", top, left: SEGURA.izq, right: SEGURA.der, transform: `scale(${interpolate(s, [0, 1], [0.6, 1])})`, transformOrigin: colaIzq ? "15% 0%" : "85% 0%", opacity: Math.min(1, s * 3) }}>
      <svg aria-hidden="true" width="90" height="70" style={{ position: "absolute", top: -58, [colaIzq ? "left" : "right"]: 70 }}>
        <path d={colaIzq ? "M20 68 L6 2 L70 68 Z" : "M70 68 L84 2 L20 68 Z"} fill="#FFFFFF" stroke={TINTA} strokeWidth="7" strokeLinejoin="round" />
      </svg>
      <div style={{ position: "relative", background: "#FFFFFF", border: `7px solid ${TINTA}`, borderRadius: 44, padding: "30px 40px" }}>
        {/* Tapa la base de la colita para que el globo se vea de una sola pieza. */}
        <div style={{ position: "absolute", top: -7, [colaIzq ? "left" : "right"]: 82, width: 58, height: 9, background: "#FFFFFF" }} />
        {children}
      </div>
    </div>
  );
};

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const baja = escena.imagen ? BAJA_CON_FOTO : 0;
  const top = 600 + baja;
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - SEGURA.izq - SEGURA.der, alto: 1500 - top, max: 230, min: 96, relacion: 0.42, interlineado: 0.94 });
  const impacto = alGolpe(usePulso(), 10, 14);
  const efecto = efectoEn(guion, "titulo");
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} cy={top + 260} />
      <div style={{ position: "absolute", inset: 0, transform: useTemblor(impacto, 18) }}>
        <Concentracion cx={ANCHO / 2} cy={top + 260} opacidad={escena.imagen ? 0.55 : 0.9} />
        <Marca texto={guion.marca} />
        <div style={{ position: "absolute", top, left: SEGURA.izq, right: SEGURA.der }}>
          {efecto ? (
            <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={-20} fondo={NARANJA}
              tamano={tamanoConEfecto(escena, efecto, ANCHO - SEGURA.izq - SEGURA.der, 1500 - top, 210, 60)} />
          ) : (
            <Golpes texto={escena.texto} destacar={escena.destacar} retraso={8} tamano={tamano} abreYa />
          )}
        </div>
        <Onomatopeya texto="¡ZAS!" en={impacto} x={560} y={top - 250} tamano={170} />
      </div>
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const baja = escena.imagen ? BAJA_CON_FOTO : 0;
  const top = 560 + baja;
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - SEGURA.izq - SEGURA.der - 100, alto: 1460 - top - 120, max: 150, min: 72, relacion: 0.42, interlineado: 0.94 });
  const efecto = efectoEn(guion, "titulo");
  // El recuadro de narración entra deslizando desde la izquierda (con un leve giro, como pegado a mano).
  const entra = interpolate(frame, [0, 10], [-120, 0], { ...limitar, easing: Easing.out(Easing.back(1.4)) });
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} cy={top + 300} />
      <Concentracion cx={ANCHO * 0.5} cy={top + 300} opacidad={0.6} />
      <Marca texto={guion.marca} />
      <div style={{ position: "absolute", top, left: SEGURA.izq - 20, right: SEGURA.der - 40, transform: `translateX(${entra}px) rotate(-1.2deg)` }}>
        {/* Sombra dura: una caja negra desplazada (sin box-shadow difuso). */}
        <div style={{ position: "absolute", inset: 0, transform: "translate(16px, 16px)", background: efecto ? AMARILLO : TINTA }} />
        {/* R2: con efecto, el recuadro se invierte (tinta con sombra amarilla): ahí se leen todas las letras, neón incluido. */}
        <div style={{ position: "relative", background: efecto ? TINTA : AMARILLO, border: `7px solid ${TINTA}`, padding: "44px 46px" }}>
          {efecto ? (
            <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={6}
              tamano={tamanoConEfecto(escena, efecto, ANCHO - SEGURA.izq - SEGURA.der - 60, 1460 - top - 120, 150, 56)} />
          ) : (
            <Golpes texto={escena.texto} destacar={escena.destacar} retraso={8} tamano={tamano} contorno={false} />
          )}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const llega = alGolpe(usePulso(), 30, 36);
  const avance = interpolate(frame, [4, llega], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  const cuenta = contarHasta(avance, escena);
  const baja = escena.imagen ? BAJA_CON_FOTO : 0;
  const banda = 440 + baja;
  const largo = escena.unidad.length;
  const letras = largo === 0 ? 0 : Math.floor(interpolate(frame, [llega + 2, llega + 2 + largo * 2], [0, largo], limitar));
  const cifras = Math.max(2.4, largoNumero(escena));
  // La unidad va abajo a la derecha de la banda: si no entra al lado del número, el número se achica para quedar arriba.
  const alLado = cifras * 500 * 0.4 + largo * 150 * 0.44 <= 860;
  const tamNumero = Math.min(alLado ? 500 : 310, Math.round(1500 / cifras));
  const cifra = efectoEn(guion, "cifra");
  const numero: React.CSSProperties = { fontFamily: BEBAS, fontSize: tamNumero, lineHeight: 0.9, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} cy={banda + 260} />
      <Concentracion cx={ANCHO / 2} cy={banda + 260} opacidad={0.7} />
      <div style={{ position: "absolute", inset: 0, transform: useTemblor(llega) }}>
        {/* Banda roja inclinada con trama más oscura: el «panel» del dato. */}
        <div style={{ position: "absolute", left: 0, right: 0, top: banda, height: 520, background: TINTA, clipPath: "polygon(0 9%, 100% 0, 100% 91%, 0 100%)" }}>
          <AbsoluteFill style={trama("rgba(255,230,0,0.16)", 16, 3)} />
        </div>
        <Marca texto={guion.marca} />
        <div style={{ position: "absolute", top: banda + 30, left: SEGURA.izq }}>
          {cifra ? (
            <TituloConEfecto texto={cifra === "peluche" ? contarHasta(1, escena) : cuenta} efecto={cifra} retraso={2} numero
              tamano={tamanoConEfecto(contarHasta(1, escena), cifra, alLado ? 860 - largo * 66 : 860, 480, tamNumero, 120)} />
          ) : (
            <>
              <div aria-hidden="true" style={{ ...numero, position: "absolute", left: 14, top: 14, color: ROJO }}>{cuenta}</div>
              <div style={{ ...numero, position: "relative", color: AMARILLO, WebkitTextStroke: `8px ${TINTA}` }}>{cuenta}</div>
            </>
          )}
        </div>
        {/* La unidad, a la derecha dentro de la banda, en papel con contorno (se lee sobre el rojo). */}
        <div style={{ position: "absolute", top: banda + 300, right: SEGURA.der - 60, fontFamily: BEBAS, fontSize: 150, lineHeight: 1, letterSpacing: "0.04em", color: PAPEL, WebkitTextStroke: `5px ${TINTA}` }}>
          {escena.unidad.toUpperCase().slice(0, letras)}
        </div>
        <Onomatopeya texto="¡BAM!" en={llega} x={600} y={banda - 140} />
        <Globo top={banda + 640} en={llega + 6}>
          <div style={{ fontFamily: INTER, fontWeight: 800, fontSize: tamanoQueEntra(escena, { ancho: 700, alto: 300, max: 76, min: 44 }), lineHeight: 1.15, color: TINTA }}>
            {partirPalabras(escena.texto, escena.destacar).map((p, i) => (
              <span key={i} style={{ color: p.destacada ? ROJO : TINTA }}>{p.texto} </span>
            ))}
          </div>
        </Globo>
      </div>
      <Impacto en={llega} />
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pincel = interpolate(frame, [12, 26], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const sigue = spring({ frame: frame - 30, fps, config: { damping: 13 } });
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const cierre = efectoEn(guion, "cierre");
  const tamMarca = cierre
    ? tamanoConEfecto(guion.marca, cierre, ANCHO - 2 * SEGURA.izq, 300, 260, 80)
    : tamanoQueEntra(guion.marca, { ancho: ANCHO - 2 * SEGURA.izq, alto: 340, max: 240, min: 90, relacion: 0.44, interlineado: 0.94 });
  return (
    <AbsoluteFill>
      <Fondo cy={620} />
      <Concentracion cx={ANCHO / 2} cy={620} opacidad={0.75} />
      <div style={{ position: "absolute", top: 470, left: SEGURA.izq, right: SEGURA.izq, display: "flex", flexDirection: "column", alignItems: "center", gap: 14 }}>
        {cierre ? (
          <TituloConEfecto texto={guion.marca} efecto={cierre} retraso={-20} tamano={tamMarca} alinear="center" fondo={NARANJA} />
        ) : (
          <Golpes texto={guion.marca} retraso={2} tamano={tamMarca} abreYa centrado />
        )}
      {/* Trazo de pincel amarillo bajo la marca: una forma irregular fija que se «pinta» con scaleX. */}
      <svg aria-hidden="true" width="720" height="60" viewBox="0 0 720 60" style={{ flexShrink: 0, transform: `scaleX(${pincel})`, transformOrigin: "left" }}>
        <path d="M4 34 C120 10 260 18 380 22 C500 26 610 8 716 18 L706 40 C600 34 470 52 350 46 C230 40 110 54 10 52 Z" fill={AMARILLO} stroke={TINTA} strokeWidth={4} />
      </svg>
      </div>
      <Globo top={1000} en={18} colaIzq={false}>
        <div style={{ fontFamily: INTER, fontWeight: 800, fontSize: tamanoQueEntra(escena, { ancho: 700, alto: 240, max: 80, min: 44 }), lineHeight: 1.15, color: TINTA }}>
          {escena.texto}
        </div>
      </Globo>
      <div style={{ position: "absolute", top: 1300, right: SEGURA.der - 60, transform: `translateX(${interpolate(sigue, [0, 1], [500, 0])}px) skewX(-10deg)`, background: TINTA, padding: "8px 28px 2px", border: `5px solid ${AMARILLO}` }}>
        <span style={{ fontFamily: BEBAS, fontSize: 64, letterSpacing: "0.18em", color: AMARILLO }}>►►►</span>
      </div>
      <div style={{ position: "absolute", top: 1440, left: SEGURA.izq, fontFamily: MONO, fontSize: 28, letterSpacing: "0.12em", color: GRIS, opacity: pie }}>
        {guion.atribucion}
      </div>
      {credito && (
        <div style={{ position: "absolute", top: 1490, left: SEGURA.izq, right: SEGURA.der, fontFamily: MONO, fontSize: 24, letterSpacing: "0.08em", color: GRIS, opacity: pie }}>
          {credito}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const EscenaShonen: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
