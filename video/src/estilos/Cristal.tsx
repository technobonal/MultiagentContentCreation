// E6 · Estilo «Cristal líquido»: la tendencia del vidrio líquido llevada a un mundo saturado propio.
// Mundo: lava de color (magenta, naranja, cian y violeta sobre un violeta casi negro) que se mueve despacio, y encima
// paneles de vidrio que REFRACTAN: dentro de cada panel va una copia ampliada del mismo fondo (una lente), con tinte,
// reflejo especular, borde de luz y un brillo que cruza al compás. Las entradas son de gelatina (estira y encoge).
// Regla de rapidez (catalogo.ts): SIN blur ni backdrop-filter (el vidrio esmerilado clásico es carísimo por cuadro):
// la refracción es una copia del fondo con scale; las manchas son degradados radiales que solo se trasladan; el borde
// y los reflejos son degradados y sombras interiores sin desenfoque. La foto, si hay, sin filter (un velo de color).
//   · Portada: panel de vidrio con las palabras que suben; lo destacado en una gota blanca; burbujas de vidrio.
//   · Dato: una lente redonda gigante con el número que cuenta y late en el golpe; la unidad en una píldora de vidrio.
//   · Frase: panel que entra en gelatina con las palabras.  · Cierre: la marca en una píldora y el CTA en un panel.
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Foto } from "../comun/Foto";
import { TituloConEfecto, altoConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { INTER, MONO } from "../comun/fuentes";
import { contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const BASE = "#0E0220";
const VIOLETA_TINTA = "#4B00B5";
const VIDRIO = "#8A2BFF"; // color medio del vidrio: elige los colores y el pelaje de la letra con efecto
const SOMBRA_TEXTO = "rgba(30,0,60,0.45)";
const ANCHO = 1080;
const ALTO = 1920;
const SEGURA = { izq: 80, der: 140 };

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

/** Alto del panel según las líneas que ocupa el texto (aprox.): sin vidrio vacío en frases cortas. */
const altoPanel = (texto: string, ancho: number, tamano: number, minimo: number, maximo: number) => {
  const porLinea = Math.max(1, Math.floor((ancho - 96) / (tamano * 0.62)));
  const lineas = Math.max(1, Math.ceil(texto.length / porLinea));
  return Math.round(Math.min(maximo, Math.max(minimo, lineas * tamano * 1.34 + 150)));
};

// Manchas de lava: centro base, radio, color y una órbita lenta (seno). Solo se trasladan: barato.
const MANCHAS = [
  { x: 0.15, y: 0.2, r: 720, color: "255,31,180", ax: 120, ay: 160, v: 0.021, f: 0 },
  { x: 0.95, y: 0.38, r: 680, color: "255,107,0", ax: 140, ay: 120, v: 0.017, f: 1.7 },
  { x: 0.2, y: 0.78, r: 760, color: "0,217,255", ax: 160, ay: 110, v: 0.015, f: 3.1 },
  { x: 0.85, y: 0.92, r: 700, color: "138,43,255", ax: 110, ay: 150, v: 0.019, f: 4.4 },
] as const;

/** El fondo completo (1080×1920): lava de manchas o la foto con un velo de color. Se usa de fondo y dentro de cada lente. */
const Escenario: React.FC<{ imagen?: Imagen }> = ({ imagen }) => {
  const frame = useCurrentFrame();
  if (imagen) {
    return (
      <AbsoluteFill style={{ background: BASE, overflow: "hidden" }}>
        <Foto imagen={imagen} />
        <AbsoluteFill style={{ background: "linear-gradient(170deg, rgba(138,43,255,0.5) 0%, rgba(255,31,180,0.32) 45%, rgba(14,2,32,0.72) 100%)" }} />
      </AbsoluteFill>
    );
  }
  return (
    <AbsoluteFill style={{ background: BASE, overflow: "hidden" }}>
      {MANCHAS.map((m, i) => {
        const x = m.x * ANCHO + m.ax * Math.sin(frame * m.v * 2 * Math.PI * 0.5 + m.f) - m.r;
        const y = m.y * ALTO + m.ay * Math.cos(frame * m.v * 2 * Math.PI * 0.4 + m.f) - m.r;
        return (
          <div
            key={i}
            style={{
              position: "absolute", left: 0, top: 0, width: 2 * m.r, height: 2 * m.r, transform: `translate(${x}px, ${y}px)`,
              background: `radial-gradient(circle, rgba(${m.color},1) 0%, rgba(${m.color},0.75) 35%, rgba(${m.color},0) 70%)`,
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};

/** Gelatina: escala X e Y con resortes desfasados (estira y encoge al llegar) + un rebote amortiguado en el golpe. */
const useGelatina = (en: number, golpe?: number) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const sx = spring({ frame: frame - en, fps, config: { damping: 9, mass: 0.6 } });
  const sy = spring({ frame: frame - en - 3, fps, config: { damping: 9, mass: 0.6 } });
  let rebote = 0;
  if (golpe !== undefined && frame >= golpe) {
    const t = frame - golpe;
    rebote = Math.exp(-t / 6) * Math.cos(t * 0.7);
  }
  return {
    escalaX: interpolate(sx, [0, 1], [0.3, 1]) * (1 + 0.07 * rebote),
    escalaY: interpolate(sy, [0, 1], [0.3, 1]) * (1 - 0.07 * rebote),
    visible: frame >= en,
    opacidad: interpolate(frame - en, [0, 5], [0, 1], limitar),
  };
};

/**
 * Panel de vidrio líquido en (x, y, ancho, alto). La lente es el mismo Escenario desplazado para que coincida con el
 * fondo y ampliado alrededor del centro del panel: así se ve la refracción sin desenfocar nada.
 */
const Vidrio: React.FC<{
  x: number; y: number; ancho: number; alto: number; radio: number; imagen?: Imagen; zoom?: number;
  en: number; golpe?: number; brillo?: number; oscuro?: boolean; children?: React.ReactNode;
}> = ({ x, y, ancho, alto, radio, imagen, zoom = 1.22, en, golpe, brillo, oscuro = false, children }) => {
  const frame = useCurrentFrame();
  const g = useGelatina(en, golpe);
  if (!g.visible) return null;
  // Brillo especular: una banda diagonal que cruza el panel en 16 cuadros (solo se dibuja mientras cruza).
  const b = brillo === undefined ? -1 : (frame - brillo) / 16;
  return (
    <div
      style={{
        position: "absolute", left: x, top: y, width: ancho, height: alto, borderRadius: radio, overflow: "hidden",
        transform: `scale(${g.escalaX}, ${g.escalaY})`, opacity: g.opacidad,
        border: "3px solid rgba(255,255,255,0.75)",
        boxShadow: "inset 0 4px 0 rgba(255,255,255,0.7), inset 0 -6px 0 rgba(40,0,80,0.35)",
      }}
    >
      <div style={{ position: "absolute", left: -x, top: -y, width: ANCHO, height: ALTO, transform: `scale(${zoom})`, transformOrigin: `${x + ancho / 2}px ${y + alto / 2}px` }}>
        <Escenario imagen={imagen} />
      </div>
      {/* Tinte del vidrio (aclara arriba, oscurece un poco abajo para que el texto blanco se lea) y reflejo especular. */}
      <AbsoluteFill style={{ background: imagen || oscuro // R2: detrás de la letra con efecto el vidrio va más oscuro, para que resalte
        ? "linear-gradient(165deg, rgba(255,255,255,0.3) 0%, rgba(60,0,110,0.42) 40%, rgba(30,0,60,0.6) 100%)"
        : "linear-gradient(165deg, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0.08) 42%, rgba(30,0,60,0.22) 100%)" }} />
      <AbsoluteFill style={{ background: "radial-gradient(60% 38% at 22% 0%, rgba(255,255,255,0.55) 0%, rgba(255,255,255,0) 100%)" }} />
      {b > 0 && b < 1 && (
        <div style={{ position: "absolute", top: -alto * 0.5, height: alto * 2, width: 140, left: interpolate(b, [0, 1], [-200, ancho + 60]), transform: "rotate(18deg)", background: "linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.55) 50%, rgba(255,255,255,0) 100%)" }} />
      )}
      <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: "0 48px" }}>{children}</div>
    </div>
  );
};

/** Burbujas de vidrio que flotan (esferas con reflejo; un degradado cada una). */
const Burbujas: React.FC<{ semilla: number }> = ({ semilla }) => {
  const frame = useCurrentFrame();
  const lista = [
    { x: 820, y: 330, r: 70 }, { x: 140, y: 1330, r: 46 }, { x: 900, y: 1500, r: 96 },
  ];
  return (
    <>
      {lista.map((p, i) => {
        const dy = 26 * Math.sin(frame * 0.06 + i * 2 + semilla);
        const dx = 14 * Math.cos(frame * 0.045 + i + semilla);
        return (
          <div
            key={i}
            style={{
              position: "absolute", left: p.x - p.r, top: p.y - p.r, width: 2 * p.r, height: 2 * p.r, borderRadius: "50%",
              transform: `translate(${dx}px, ${dy}px)`, border: "2px solid rgba(255,255,255,0.7)",
              background: "radial-gradient(circle at 32% 28%, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.3) 14%, rgba(255,255,255,0.05) 48%, rgba(255,255,255,0.22) 78%, rgba(255,255,255,0.5) 100%)",
            }}
          />
        );
      })}
    </>
  );
};

/** Palabras que suben al compás; la destacada va en una gota blanca con tinta violeta. */
const Palabras: React.FC<{ texto: string; destacar?: string; retraso: number; tamano: number; abreYa?: boolean }> = ({
  texto, destacar, retraso, tamano, abreYa = false,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 4);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", columnGap: tamano * 0.22, rowGap: tamano * 0.1, textAlign: "center" }}>
      {palabras.map((p, i) => {
        const e = entradas[i] ?? retraso;
        const s = spring({ frame: frame - e, fps, config: { damping: 11, mass: 0.5 } });
        return (
          <span
            key={i}
            data-palabra=""
            style={{
              display: "inline-block", fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1.12, letterSpacing: "-0.03em",
              opacity: frame < e ? 0 : Math.min(1, s * 2),
              transform: `translateY(${interpolate(s, [0, 1], [tamano * 0.5, 0])}px) scale(${interpolate(s, [0, 1], [0.85, 1])})`,
              color: p.destacada ? VIOLETA_TINTA : "#FFFFFF",
              background: p.destacada ? "#FFFFFF" : "transparent",
              borderRadius: tamano * 0.45, padding: p.destacada ? `0 ${tamano * 0.22}px` : 0,
              textShadow: p.destacada ? undefined : `0 ${Math.round(tamano * 0.05)}px 0 ${SOMBRA_TEXTO}`,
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
  const golpe = alGolpe(usePulso(), 18, 20);
  const ancho = ANCHO - 2 * SEGURA.izq;
  const tamano = tamanoQueEntra(escena, { ancho: ancho - 96, alto: 560, max: 124, min: 64, relacion: 0.62, interlineado: 1.22 });
  const y = escena.imagen ? 900 : 560;
  const efecto = efectoEn(guion, "titulo");
  const tamEfecto = efecto ? tamanoConEfecto(escena, efecto, ancho - 110, 560, 170, 54) : 0;
  const alto = efecto ? altoConEfecto(escena.texto, efecto, ancho - 110, tamEfecto) + 130 : altoPanel(escena.texto, ancho, tamano, 300, 680);
  return (
    <AbsoluteFill>
      <Escenario imagen={escena.imagen} />
      <Burbujas semilla={0} />
      <Vidrio x={SEGURA.izq} y={y} ancho={ancho} alto={alto} radio={72} imagen={escena.imagen} en={-6} golpe={golpe} brillo={golpe} oscuro={!!efecto}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={-20} tamano={tamEfecto} alinear="center" fondo={VIDRIO} />
        ) : (
          <Palabras texto={escena.texto} destacar={escena.destacar} retraso={4} tamano={tamano} abreYa />
        )}
      </Vidrio>
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const golpe = alGolpe(usePulso(), 16, 18);
  const ancho = ANCHO - 2 * SEGURA.izq;
  const tamano = tamanoQueEntra(escena, { ancho: ancho - 96, alto: 600, max: 112, min: 60, relacion: 0.62, interlineado: 1.22 });
  const y = escena.imagen ? 880 : 520;
  const efecto = efectoEn(guion, "titulo");
  const tamEfecto = efecto ? tamanoConEfecto(escena, efecto, ancho - 110, 600, 150, 50) : 0;
  const alto = efecto ? altoConEfecto(escena.texto, efecto, ancho - 110, tamEfecto) + 130 : altoPanel(escena.texto, ancho, tamano, 300, 720);
  return (
    <AbsoluteFill>
      <Escenario imagen={escena.imagen} />
      <Burbujas semilla={2} />
      <Vidrio x={SEGURA.izq} y={y} ancho={ancho} alto={alto} radio={72} imagen={escena.imagen} en={0} golpe={golpe} brillo={golpe} oscuro={!!efecto}>
        {efecto ? (
          <TituloConEfecto texto={escena.texto} efecto={efecto} retraso={4} tamano={tamEfecto} alinear="center" fondo={VIDRIO} />
        ) : (
          <Palabras texto={escena.texto} destacar={escena.destacar} retraso={6} tamano={tamano} />
        )}
      </Vidrio>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const llega = alGolpe(usePulso(), 24, 28);
  const avance = interpolate(frame, [2, llega], [0, 1], { ...limitar, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const cuenta = contarHasta(avance, escena);
  const digitos = Math.max(2, largoNumero(escena));
  const diametro = 720;
  const cx = (ANCHO - diametro) / 2;
  const cy = 250;
  const tamNumero = Math.min(330, Math.round(560 / (0.6 * digitos)));
  const ancho = ANCHO - 2 * SEGURA.izq;
  const tamano = tamanoQueEntra(escena, { ancho: ancho - 96, alto: 380, max: 84, min: 50, relacion: 0.62, interlineado: 1.22 });
  const yTexto = cy + diametro + 150;
  const cifra = efectoEn(guion, "cifra");
  return (
    <AbsoluteFill>
      <Escenario imagen={escena.imagen} />
      <Burbujas semilla={4} />
      <Vidrio x={cx} y={cy} ancho={diametro} alto={diametro} radio={diametro / 2} imagen={escena.imagen} zoom={1.4} en={-4} golpe={llega} brillo={llega} oscuro={!!cifra}>
        {cifra ? (
          <TituloConEfecto texto={cifra === "peluche" ? contarHasta(1, escena) : cuenta} efecto={cifra} retraso={0} numero alinear="center" fondo={VIDRIO}
            tamano={tamanoConEfecto(contarHasta(1, escena), cifra, diametro - 130, 440, 400, 110)} />
        ) : (
          <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: tamNumero, lineHeight: 1, letterSpacing: "-0.05em", fontVariantNumeric: "tabular-nums", color: "#FFFFFF", textShadow: `0 10px 0 ${SOMBRA_TEXTO}` }}>
            {cuenta}
          </span>
        )}
      </Vidrio>
      {escena.unidad && (
        <Vidrio x={(ANCHO - 520) / 2} y={cy + diametro - 60} ancho={520} alto={130} radio={65} imagen={escena.imagen} en={llega - 2} golpe={llega + 4}>
          <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: tamanoQueEntra(escena.unidad, { ancho: 440, alto: 100, max: 76, min: 36, relacion: 0.62 }), color: "#FFFFFF", textTransform: "uppercase", letterSpacing: "0.02em", textShadow: `0 4px 0 ${SOMBRA_TEXTO}`, whiteSpace: "nowrap" }}>
            {escena.unidad}
          </span>
        </Vidrio>
      )}
      <Vidrio x={SEGURA.izq} y={yTexto} ancho={ancho} alto={altoPanel(escena.texto, ancho, tamano, 240, 480)} radio={60} imagen={escena.imagen} en={llega - 4}>
        <Palabras texto={escena.texto} destacar={escena.destacar} retraso={llega} tamano={tamano} />
      </Vidrio>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const ancho = ANCHO - 2 * SEGURA.izq;
  const tamMarca = tamanoQueEntra(guion.marca, { ancho: ancho - 120, alto: 160, max: 130, min: 40, relacion: 0.62 });
  const tamano = tamanoQueEntra(escena, { ancho: ancho - 96, alto: 440, max: 100, min: 56, relacion: 0.62, interlineado: 1.22 });
  const cierre = efectoEn(guion, "cierre");
  // El brillo vuelve a cruzar la marca cada 45 cuadros: el cierre queda vivo mientras se lee.
  const brilloMarca = 10 + 45 * Math.floor(Math.max(0, frame - 10) / 45);
  return (
    <AbsoluteFill>
      <Escenario />
      <Burbujas semilla={6} />
      <Vidrio x={SEGURA.izq} y={400} ancho={ancho} alto={240} radio={120} en={-4} brillo={brilloMarca} oscuro={!!cierre}>
        {cierre ? (
          <TituloConEfecto texto={guion.marca} efecto={cierre} retraso={-20} alinear="center" fondo={VIDRIO}
            tamano={tamanoConEfecto(guion.marca, cierre, ancho - 150, 190, 180, 60)} />
        ) : (
          <span style={{ fontFamily: INTER, fontWeight: 900, fontSize: tamMarca, letterSpacing: "-0.04em", color: "#FFFFFF", textShadow: `0 8px 0 ${SOMBRA_TEXTO}`, lineHeight: 1.05, textAlign: "center" }}>
            {guion.marca}
          </span>
        )}
      </Vidrio>
      <Vidrio x={SEGURA.izq} y={720} ancho={ancho} alto={altoPanel(escena.texto, ancho, tamano, 280, 560)} radio={64} en={8} golpe={alGolpe(usePulso(), 24, 26)}>
        <Palabras texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} retraso={10} tamano={tamano} />
      </Vidrio>
      <div style={{ position: "absolute", top: 1440, left: SEGURA.izq, fontFamily: MONO, fontSize: 28, letterSpacing: "0.12em", color: "rgba(255,255,255,0.85)", opacity: pie }}>
        {guion.atribucion}
      </div>
      {credito && (
        <div style={{ position: "absolute", top: 1490, left: SEGURA.izq, right: SEGURA.der, fontFamily: MONO, fontSize: 24, letterSpacing: "0.08em", color: "rgba(255,255,255,0.85)", opacity: pie }}>
          {credito}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const EscenaCristal: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
