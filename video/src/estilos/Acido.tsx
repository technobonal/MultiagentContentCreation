// E4 · Estilo «Ácido»: brutalismo ácido. Mundo propio: negro, verde lima ácido y blanco; Inter 900 ESTIRADA en vertical
// (scaleY), JetBrains Mono para etiquetas de código, retícula visible, cintas de texto que corren y glitch en los golpes.
// Regla de rapidez (catalogo.ts): retícula = degradado estático; cintas = un translateX; estirado = transform;
// el glitch son 2 copias recortadas (clip-path) que existen solo 4 cuadros. Sin filter, blur, sombras ni mezclas.
//   · Portada: cada palabra «se estira» desde la línea base al compás; la destacada en un bloque lima; cintas arriba y abajo.
//   · Dato: número gigante estirado que cuenta, barra que se llena y glitch en el golpe; el texto en una caja con borde.
//   · Frase: palabras que se tipean con cursor; la destacada en bloque lima.
//   · Cierre: la marca estirada a todo el ancho, el CTA en una cinta y una estrella ✱ que gira.
// R2: con `guion.efecto`, los textos grandes (portada, frase, cifra y cierre, según `efecto_en`) llevan la letra con
// efecto en vez del estirado; va fuera del glitch (sus copias repetirían el efecto y las hebras del Peluche).
import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { encajar, Foto, useProporcion } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { INTER, MONO } from "../comun/fuentes";
import { contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const NEGRO = "#0B0B0B";
const LIMA = "#C8FF00";
const BLANCO = "#F2F2EE";
const TENUE = "rgba(242,242,238,0.55)";
const ANCHO = 1080;
const SEGURA = { izq: 80, der: 140 };
const ESTIRA = 1.32; // cuánto se estira la letra en vertical (la firma del estilo)

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Retícula de 90 px en líneas finas: estática (Chrome la pinta una vez por escena).
const RETICULA = `repeating-linear-gradient(0deg, rgba(242,242,238,0.07) 0 2px, transparent 2px 90px),
  repeating-linear-gradient(90deg, rgba(242,242,238,0.07) 0 2px, transparent 2px 90px), ${NEGRO}`;

const Fondo: React.FC<{ imagen?: Imagen; ancho?: number /* con el número gigante al lado, menos */ }> = ({ imagen, ancho = 800 }) => {
  const t = encajar(useProporcion(imagen?.src), ancho, 690); // el recuadro toma la forma de la foto
  return (
  <AbsoluteFill style={{ background: RETICULA, overflow: "hidden" }}>
    {imagen && (
      // La foto en un recuadro duro a la derecha, en gris y alto contraste, con un marco lima (sin velo: es un objeto).
      <div style={{ position: "absolute", top: 230, right: 0, width: t.ancho + 10, height: t.alto + 10, borderLeft: `10px solid ${LIMA}`, borderBottom: `10px solid ${LIMA}`, overflow: "hidden" }}>
        <Foto imagen={imagen} filtro="grayscale(1) contrast(1.4)" caja={t} />
      </div>
    )}
  </AbsoluteFill>
  );
};

/** Etiqueta de código: «[ PORTADA ]», «// DATO»… en mono, lima. */
const Etiqueta: React.FC<{ texto: string; top: number; izq?: number }> = ({ texto, top, izq = SEGURA.izq }) => (
  <div style={{ position: "absolute", top, left: izq, fontFamily: MONO, fontSize: 30, letterSpacing: "0.14em", color: LIMA }}>{texto}</div>
);

/** Cinta: una banda con texto repetido que corre de lado (un solo translateX por cuadro). */
const Cinta: React.FC<{ texto: string; top: number; invertida?: boolean; giro?: number; velocidad?: number }> = ({
  texto, top, invertida = false, giro = 0, velocidad = 6,
}) => {
  const frame = useCurrentFrame();
  const unidad = `${texto.toUpperCase()} ✱ `;
  const fila = unidad.repeat(Math.ceil(60 / Math.max(4, unidad.length)) + 2);
  const desplazo = -((frame * velocidad) % (unidad.length * 30)); // ~30 px por carácter en 46 px mono
  return (
    // data-qa-cinta: sale del cuadro a propósito (el QA de estilos no lo cuenta como texto cortado).
    <div data-qa-cinta="" style={{ position: "absolute", top, left: -60, width: ANCHO + 120, height: 78, background: invertida ? NEGRO : LIMA, borderTop: `3px solid ${LIMA}`, borderBottom: `3px solid ${LIMA}`, overflow: "hidden", transform: `rotate(${giro}deg)` }}>
      <div style={{ whiteSpace: "nowrap", fontFamily: MONO, fontWeight: 700, fontSize: 46, lineHeight: "72px", color: invertida ? LIMA : NEGRO, transform: `translateX(${desplazo}px)` }}>
        {fila}
      </div>
    </div>
  );
};

/** Glitch: durante 4 cuadros desde `en`, dos franjas del contenido se corren de lado (copias recortadas). */
const Glitch: React.FC<{ en: number; children: React.ReactNode }> = ({ en, children }) => {
  const frame = useCurrentFrame();
  const t = frame - en;
  const activo = t >= 0 && t < 4;
  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <div style={{ position: "absolute", inset: 0, opacity: activo && t % 2 === 0 ? 0.0 : 1 }}>{children}</div>
      {activo && (
        <>
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, clipPath: `inset(${30 + t * 7}% 0 ${52 - t * 5}% 0)`, transform: `translateX(${t % 2 ? -46 : 38}px)` }}>{children}</div>
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, clipPath: `inset(${55 - t * 4}% 0 ${30 + t * 3}% 0)`, transform: `translateX(${t % 2 ? 60 : -34}px)` }}>{children}</div>
          <div aria-hidden="true" style={{ position: "absolute", inset: 0, clipPath: "inset(0 0 0 0)", opacity: t % 2 === 0 ? 1 : 0 }}>
            <div style={{ position: "absolute", inset: 0, transform: "translateX(-12px)" }}>{children}</div>
          </div>
        </>
      )}
    </div>
  );
};

/** Palabras que se estiran desde la línea base al compás; la destacada, negra sobre un bloque lima. */
const Estirar: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number; abreYa?: boolean; centrado?: boolean }> = ({
  texto, destacar, retraso, tamano, abreYa = false, centrado = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 3);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: centrado ? "center" : "flex-start", columnGap: tamano * 0.2, rowGap: tamano * 0.38 }}>
      {palabras.map((p, i) => {
        const s = spring({ frame: frame - (entradas[i] ?? retraso), fps, config: { damping: 13, mass: 0.5 } });
        return (
          <span
            key={i}
            data-palabra=""
            style={{
              display: "inline-block", fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 0.86,
              letterSpacing: "-0.045em", textTransform: "uppercase", transformOrigin: "50% 100%",
              transform: `scaleY(${interpolate(s, [0, 1], [0, ESTIRA])})`,
              ...(p.destacada ? { background: LIMA, color: NEGRO, padding: `0 ${tamano * 0.08}px` } : { color: BLANCO }),
            }}
          >
            {p.texto}
          </span>
        );
      })}
    </div>
  );
};

/** Tipeo: las palabras aparecen enteras al compás, con un cursor de bloque lima que titila al final. */
const Tipeo: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number }> = ({ texto, destacar, retraso, tamano }) => {
  const frame = useCurrentFrame();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 3);
  const visibles = entradas.filter((e) => frame >= e).length;
  const cursor = Math.floor(frame / 8) % 2 === 0;
  return (
    <div style={{ fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1.08, letterSpacing: "-0.035em", textTransform: "uppercase", color: BLANCO }}>
      {palabras.map((p, i) => (
        <span key={i} data-palabra="" style={{ visibility: i < visibles ? "visible" : "hidden" }}>
          <span style={p.destacada ? { background: LIMA, color: NEGRO, padding: "0 0.08em" } : undefined}>{p.texto}</span>{" "}
        </span>
      ))}
      <span aria-hidden="true" style={{ display: "inline-block", width: tamano * 0.5, height: tamano * 0.82, background: LIMA, verticalAlign: "-0.1em", opacity: cursor ? 1 : 0 }} />
    </div>
  );
};

/** Estrella ✱ que gira (sticker): transform rotate, nada más. */
const Estrella: React.FC<{ x: number; y: number; tam?: number }> = ({ x, y, tam = 150 }) => {
  const frame = useCurrentFrame();
  return (
    <div aria-hidden="true" style={{ position: "absolute", left: x, top: y, fontFamily: INTER, fontWeight: 900, fontSize: tam, lineHeight: 1, color: LIMA, transform: `rotate(${frame * 3}deg)` }}>✱</div>
  );
};

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const top = escena.imagen ? 1000 : 600;
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - SEGURA.izq - SEGURA.der, alto: (1480 - top) / ESTIRA, max: 150, min: 64, relacion: 0.68, interlineado: 1.25 });
  const impacto = alGolpe(usePulso(), 10, 14);
  const efecto = efectoEn(guion, "titulo");
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Cinta texto={guion.marca} top={110} />
      <Glitch en={impacto}>
        <Etiqueta texto="[ 01 ] ////" top={top - 90} />
        {!efecto && (
          <div style={{ position: "absolute", top: top + tamano * 0.3, left: SEGURA.izq, right: SEGURA.der }}>
            <Estirar texto={escena.texto} destacar={escena.destacar} retraso={8} tamano={tamano} abreYa />
          </div>
        )}
      </Glitch>
      {efecto && (
        <div style={{ position: "absolute", top, left: SEGURA.izq, right: SEGURA.der }}>
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={-20}
            tamano={tamanoConEfecto(escena, efecto, ANCHO - SEGURA.izq - SEGURA.der, 1480 - top, 170, 56)} />
        </div>
      )}
      {!escena.imagen && <Estrella x={800} y={330} />}
      <Cinta texto={guion.marca} top={1530} invertida giro={-3} velocidad={-5} />
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const top = escena.imagen ? 1000 : 560;
  const tamano = tamanoQueEntra(escena, { ancho: ANCHO - SEGURA.izq - SEGURA.der - 40, alto: 1460 - top, max: 110, min: 56, relacion: 0.68, interlineado: 1.08 });
  const barra = interpolate(frame, [0, 12], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} />
      <Cinta texto={guion.marca} top={110} invertida velocidad={4} />
      <Etiqueta texto="> frase_" top={top - 80} />
      {/* Barra lima vertical que «abre» el bloque de texto (scaleY). */}
      <div style={{ position: "absolute", top, left: SEGURA.izq - 30, width: 12, height: 1460 - top, background: LIMA, transformOrigin: "top", transform: `scaleY(${barra})` }} />
      <div style={{ position: "absolute", top, left: SEGURA.izq + 10, right: SEGURA.der }}>
        {efectoEn(guion, "titulo") ? (
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "titulo")!} retraso={6}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, ANCHO - SEGURA.izq - SEGURA.der - 40, 1460 - top, 130, 56)} />
        ) : (
          <Tipeo texto={escena.texto} destacar={escena.destacar} retraso={6} tamano={tamano} />
        )}
      </div>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const llega = alGolpe(usePulso(), 30, 36);
  const avance = interpolate(frame, [4, llega], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  const cuenta = contarHasta(avance, escena);
  const largo = escena.unidad.length;
  const letras = largo === 0 ? 0 : Math.floor(interpolate(frame, [llega, llega + largo * 2], [0, largo], limitar));
  const digitos = Math.max(2, largoNumero(escena));
  // Con foto (recuadro a la derecha, de 230 a 930) el número se queda en la mitad izquierda; sin foto, más grande.
  const tamNumero = Math.min(escena.imagen ? 360 : 420, Math.round((escena.imagen ? 440 : 900) / (0.62 * digitos)));
  // El número mide 0,8 × tamaño y se estira (ESTIRA + 0,25): debajo van la unidad, la barra y la caja.
  const yUnidad = 360 + Math.round(tamNumero * 0.8 * (ESTIRA + 0.25)) + (!/[.,]/.test(contarHasta(1, escena)) ? 20 : 90); // la coma baja de la línea
  const yBarra = Math.max(yUnidad + 100, escena.imagen ? 970 : 0);
  const yCaja = yBarra + 70;
  const textoEn = llega + 4;
  const caja = spring({ frame: frame - textoEn, fps: useVideoConfig().fps, config: { damping: 14 } });
  const cifra = efectoEn(guion, "cifra");
  return (
    <AbsoluteFill>
      <Fondo imagen={escena.imagen} ancho={560} />
      <Cinta texto={guion.marca} top={110} />
      <Glitch en={llega}>
        <Etiqueta texto="// dato" top={300} />
        {!cifra && (
          <div style={{ position: "absolute", top: 360, left: SEGURA.izq - 10, fontFamily: INTER, fontWeight: 900, fontSize: tamNumero, lineHeight: 0.8, letterSpacing: "-0.06em", fontVariantNumeric: "tabular-nums", color: LIMA, transformOrigin: "left top", transform: `scaleY(${ESTIRA + 0.25})` }}>
            {cuenta}
          </div>
        )}
        <div style={{ position: "absolute", top: yUnidad, left: SEGURA.izq, fontFamily: MONO, fontWeight: 700, fontSize: 60, letterSpacing: "0.2em", color: BLANCO }}>
          {escena.unidad.toUpperCase().slice(0, letras)}
        </div>
      </Glitch>
      {cifra && (
        // La cifra con efecto: más alta que ancha (Bebas), ocupa el alto del número estirado.
        <div style={{ position: "absolute", top: 360, left: SEGURA.izq - 10 }}>
          <TituloConEfecto texto={cifra === "peluche" ? contarHasta(1, escena) : cuenta} efecto={cifra} retraso={2} numero
            tamano={tamanoConEfecto(contarHasta(1, escena), cifra, ANCHO - SEGURA.izq - SEGURA.der, 700, Math.round(tamNumero * 1.25), 120)} />
        </div>
      )}
      {/* Barra de avance: se llena con la cuenta (scaleX). */}
      <div style={{ position: "absolute", top: yBarra, left: SEGURA.izq, width: ANCHO - SEGURA.izq - SEGURA.der, height: 22, border: `3px solid ${LIMA}` }}>
        <div style={{ width: "100%", height: "100%", background: LIMA, transformOrigin: "left", transform: `scaleX(${avance})` }} />
      </div>
      <div style={{ position: "absolute", top: yCaja, left: SEGURA.izq, right: SEGURA.der, border: `4px solid ${BLANCO}`, padding: "26px 30px", opacity: Math.min(1, caja * 2), transform: `translateY(${interpolate(caja, [0, 1], [40, 0])}px)` }}>
        <div style={{ fontFamily: INTER, fontWeight: 800, fontSize: tamanoQueEntra(escena, { ancho: 760, alto: 240, max: 64, min: 38 }), lineHeight: 1.12, color: BLANCO }}>
          {partirPalabras(escena.texto, escena.destacar).map((p, i) => (
            <span key={i} style={p.destacada ? { background: LIMA, color: NEGRO } : undefined}>{p.texto} </span>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const s = spring({ frame, fps, config: { damping: 14, mass: 0.6 } });
  const llamado = interpolate(frame, [12, 22], [0, 1], { ...limitar, easing: Easing.out(Easing.cubic) });
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  // La marca ocupa todo el ancho: el tamaño sale de su largo; se estira en vertical como cartel.
  const tamMarca = Math.min(300, Math.round(1500 / Math.max(3, guion.marca.length)));
  const cierre = efectoEn(guion, "cierre");
  return (
    <AbsoluteFill>
      <Fondo />
      <Estrella x={760} y={250} tam={190} />
      {cierre ? (
        <div style={{ position: "absolute", top: 440, left: SEGURA.izq }}>
          <TituloConEfecto texto={guion.marca} efecto={cierre} retraso={2}
            tamano={tamanoConEfecto(guion.marca, cierre, ANCHO - SEGURA.izq - SEGURA.der, 360, 300, 80)} />
        </div>
      ) : guion.firma ? (
        // E4-3: el nombre de la persona puede tener varias palabras: crece hacia arriba desde la cinta.
        <div style={{ position: "absolute", bottom: 1920 - 830, left: SEGURA.izq, width: ANCHO - SEGURA.izq - SEGURA.der, fontFamily: INTER, fontWeight: 900, fontSize: tamanoQueEntra(guion.marca, { ancho: ANCHO - SEGURA.izq - SEGURA.der, alto: 300, max: 240, min: 60, relacion: 0.72, interlineado: 0.9 }), lineHeight: 0.9, letterSpacing: "-0.05em", textTransform: "uppercase", color: BLANCO, transformOrigin: "left bottom", transform: `scaleY(${interpolate(s, [0, 1], [0, ESTIRA])})` }}>
          {guion.marca}
        </div>
      ) : (
        <div style={{ position: "absolute", top: 480, left: SEGURA.izq, fontFamily: INTER, fontWeight: 900, fontSize: tamMarca, lineHeight: 0.86, letterSpacing: "-0.05em", textTransform: "uppercase", color: BLANCO, transformOrigin: "left bottom", transform: `scaleY(${interpolate(s, [0, 1], [0, ESTIRA + 0.4])})` }}>
          {guion.marca}
        </div>
      )}
      <Cinta texto={escena.texto} top={880} giro={-4} velocidad={7} />
      <Cinta texto={escena.texto} top={985} invertida giro={3} velocidad={-6} />
      {/* El llamado también va quieto y entero: en las cintas uno largo pasa y no se llega a leer. */}
      <div style={{ position: "absolute", top: 1130, left: SEGURA.izq, right: SEGURA.der, fontFamily: INTER, fontWeight: 900, fontSize: tamanoQueEntra(escena, { ancho: ANCHO - SEGURA.izq - SEGURA.der, alto: 270, max: 76, min: 44, relacion: 0.68, interlineado: 1.08 }), lineHeight: 1.08, letterSpacing: "-0.035em", textTransform: "uppercase", color: BLANCO, opacity: llamado, transform: `translateY(${(1 - llamado) * 40}px)` }}>
        {escena.texto}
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

export const EscenaAcido: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
