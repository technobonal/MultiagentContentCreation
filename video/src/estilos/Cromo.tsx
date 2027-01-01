// E8 · Estilo «Y2K cromo»: estética del cambio de milenio (lenguaje gráfico original, sin marcas ni personajes).
// Mundo propio: noche índigo eléctrica con una grilla de neón cian en perspectiva que corre hacia el horizonte, un
// resplandor magenta, burbujas iridiscentes que flotan y destellos de cuatro puntas que titilan. Las letras son de
// CROMO LÍQUIDO (degradé metálico recortado al texto) con un volumen duro en azul noche y magenta; un brillo cruza cada
// palabra. Lo destacado va en cromo iridiscente (rosa → cian → lima). Al entrar, cada palabra se estira como goma.
// Regla de rapidez (catalogo.ts): degradés recortados al texto (pintura, no filtros), copias duras sin desenfoque, la
// grilla mueve solo su background-position y todo lo demás es transform/opacity. Sin blur, sin drop-shadow, sin mezclas.
//   · Portada: el titular en cromo que rebota palabra por palabra; destello en el golpe.
//   · Dato: la cifra gigante en cromo cuenta hasta el golpe; anillo de onda y destellos; la unidad en un botón «aqua».
//   · Frase: palabras en cromo al compás; lo destacado iridiscente con un destello.
//   · Cierre: la marca en cromo, el CTA y la atribución. Sin textos fijos de un idioma.
import React from "react";
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { encajar, Foto, useProporcion } from "../comun/Foto";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";
import { INTER, MONO } from "../comun/fuentes";
import { contarHasta, largoNumero, partirPalabras, tamanoQueEntra } from "../comun/texto";
import { efectoEn, type Escena, type EscenaCierre, type EscenaDato, type EscenaFrase, type EscenaPortada, type Guion, type Imagen } from "../guion";
import { creditoMusica } from "../sonido/biblioteca";
import { alGolpe, entradasDePalabras, usePulso } from "../sonido/pulso";

const NOCHE = "#07001F";
const INDIGO = "#1E0A63";
const PROFUNDO = "#140544";
const MAGENTA = "#FF2BD6";
const CIAN = "#2BF0FF";
const LIMA = "#C6FF3D";
const ANCHO = 1080;
const SEGURA = { izq: 80, der: 140 };

const limitar = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;

// Cromo: franjas claras y una línea de horizonte oscura al medio (el reflejo del metal).
const CROMO = "linear-gradient(180deg, #FFFFFF 0%, #E6EBFF 28%, #9AA2D8 46%, #1C1A48 50%, #C4CEFF 54%, #FFFFFF 72%, #A9B4F0 100%)";
const IRIS = "linear-gradient(180deg, #FFFFFF 0%, #FFC4F4 26%, #FF2BD6 46%, #3A0A5C 50%, #2BF0FF 55%, #E6FFFF 72%, #C6FF3D 100%)";
// Brillo que cruza la palabra (una banda blanca diagonal que se desplaza).
const BRILLO = "linear-gradient(105deg, transparent 0 42%, rgba(255,255,255,0.95) 49%, transparent 56%)";

/** Como tamanoQueEntra, pero además la palabra más larga entra en una línea (Inter 900 en mayúsculas, con volumen). */
function tamanoCromo(texto: Parameters<typeof tamanoQueEntra>[0], opciones: Parameters<typeof tamanoQueEntra>[1]): number {
  return tamanoQueEntra(texto, { ...opciones, anchoLetra: 0.8 });
}

/** Fondo: noche índigo, resplandor magenta en el horizonte y grilla de neón que corre (solo background-position). */
/** `baja`: con foto el texto ocupa la mitad de abajo, así que el horizonte baja para no cruzarlo. */
const Fondo: React.FC<{ baja?: number }> = ({ baja = 0 }) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{ background: `radial-gradient(120% 70% at 50% 30%, ${INDIGO}, ${PROFUNDO} 55%, ${NOCHE})`, overflow: "hidden" }}>
      <div style={{ position: "absolute", left: -200, right: -200, top: 1250 + baja, height: 260, background: `radial-gradient(50% 50% at 50% 50%, rgba(255,43,214,0.55), rgba(255,43,214,0) 70%)` }} />
      <div
        style={{
          position: "absolute", left: -600, right: -600, top: 1384 + baja, height: 900,
          transform: "perspective(520px) rotateX(64deg)", transformOrigin: "50% 0%",
          backgroundImage: `linear-gradient(rgba(43,240,255,0.75) 3px, transparent 3px), linear-gradient(90deg, rgba(43,240,255,0.75) 3px, transparent 3px)`,
          backgroundSize: "120px 120px", backgroundPosition: `0 ${(frame * 5) % 120}px`,
        }}
      />
      {/* La línea del horizonte, nítida. */}
      <div style={{ position: "absolute", left: 0, right: 0, top: 1380 + baja, height: 6, background: `linear-gradient(90deg, transparent, ${MAGENTA} 20%, #FFFFFF 50%, ${CIAN} 80%, transparent)` }} />
      <Burbujas />
      <Destellos />
    </AbsoluteFill>
  );
};

const BURBUJAS = [
  { x: 70, y: 260, r: 110, fase: 0 },
  { x: 860, y: 520, r: 80, fase: 2 },
  { x: 900, y: 140, r: 46, fase: 4 },
  { x: 140, y: 1180, r: 58, fase: 1 },
];

/** Burbujas iridiscentes que flotan (degradé radial + reflejo; sin filtros). */
const Burbujas: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <>
      {BURBUJAS.map((b, i) => (
        <div
          key={i}
          style={{
            position: "absolute", left: b.x - b.r, top: b.y - b.r, width: b.r * 2, height: b.r * 2, borderRadius: "50%",
            transform: `translateY(${Math.sin(frame / 22 + b.fase) * 18}px)`,
            background: `radial-gradient(circle at 32% 28%, rgba(255,255,255,0.95) 0 8%, rgba(255,255,255,0) 22%),
              radial-gradient(circle at 50% 50%, rgba(43,240,255,0) 52%, rgba(43,240,255,0.55) 66%, rgba(255,43,214,0.7) 82%, rgba(198,255,61,0.6) 100%)`,
          }}
        />
      ))}
    </>
  );
};

/** Destello de cuatro puntas (curvas hacia adentro). */
const Estrella: React.FC<{ x: number; y: number; tamano: number; escala: number; giro?: number; color?: string }> = ({ x, y, tamano, escala, giro = 0, color = "#FFFFFF" }) => (
  <svg aria-hidden="true" width={tamano} height={tamano} viewBox="-1 -1 2 2" style={{ position: "absolute", left: x - tamano / 2, top: y - tamano / 2, transform: `rotate(${giro}deg) scale(${escala})`, overflow: "visible" }}>
    <path d="M0 -1 C0.08 -0.08 0.08 -0.08 1 0 C0.08 0.08 0.08 0.08 0 1 C-0.08 0.08 -0.08 0.08 -1 0 C-0.08 -0.08 -0.08 -0.08 0 -1Z" fill={color} />
  </svg>
);

const DESTELLOS = [
  { x: 200, y: 150, t: 54 }, { x: 960, y: 330, t: 40 }, { x: 110, y: 640, t: 34 },
  { x: 980, y: 900, t: 48 }, { x: 560, y: 90, t: 30 }, { x: 860, y: 1260, t: 36 },
];

const Destellos: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <>
      {DESTELLOS.map((d, i) => (
        <Estrella key={i} x={d.x} y={d.y} tamano={d.t} escala={0.25 + 0.75 * Math.abs(Math.sin(frame / 14 + i * 1.7))} giro={frame * 0.8} color={i % 3 === 0 ? CIAN : i % 3 === 1 ? "#FFFFFF" : MAGENTA} />
      ))}
    </>
  );
};

/** Texto de cromo: degradé recortado + brillo que cruza; detrás, un volumen duro en azul noche y magenta. */
const TextoCromo: React.FC<{ texto: string; tamano: number; iris?: boolean; brillo: number; estilo?: React.CSSProperties }> = ({ texto, tamano, iris = false, brillo, estilo }) => {
  const base: React.CSSProperties = { fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1.02, letterSpacing: "-0.035em", textTransform: "uppercase", whiteSpace: "nowrap", ...estilo };
  const capa = (dx: number, dy: number, color: string) => (
    <span aria-hidden="true" style={{ ...base, position: "absolute", left: 0, top: 0, transform: `translate(${dx}px, ${dy}px)`, color }}>{texto}</span>
  );
  return (
    <span style={{ position: "relative", display: "inline-block" }}>
      {capa(tamano * 0.035, tamano * 0.1, MAGENTA)}
      {capa(tamano * 0.015, tamano * 0.05, NOCHE)}
      <span
        data-palabra=""
        style={{
          ...base, position: "relative", display: "inline-block", color: "transparent",
          backgroundImage: `${BRILLO}, ${iris ? IRIS : CROMO}`, backgroundSize: "300% 100%, 100% 100%",
          backgroundPosition: `${brillo}% 0, 0 0`, backgroundRepeat: "no-repeat",
          WebkitBackgroundClip: "text", backgroundClip: "text",
        }}
      >
        {texto}
      </span>
    </span>
  );
};

/** Posición del brillo: cruza una vez al entrar y vuelve a cruzar cada 2 s. */
function posicionBrillo(frame: number, desde: number): number {
  const t = (frame - desde) % 60;
  return interpolate(t, [0, 18], [100, 0], limitar);
}

/** Palabras de cromo al compás: cada una entra estirada (goma) y rebota; lo destacado es iridiscente con un destello. */
const Palabras: React.FC<{ texto: string; destacar?: string; tamano: number; retraso: number; abreYa?: boolean }> = ({ texto, destacar, tamano, retraso, abreYa = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras(usePulso(), palabras.length, retraso, 4);
  if (abreYa && entradas.length > 0) entradas[0] = -20;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "baseline", columnGap: tamano * 0.3, rowGap: tamano * 0.14, transform: "skewX(-7deg)" }}>
      {palabras.map((p, i) => {
        const e = entradas[i] ?? retraso;
        const t = frame - e;
        if (t < 0) return <span key={i} style={{ visibility: "hidden" }}><TextoCromo texto={p.texto} tamano={tamano} brillo={100} /></span>;
        const s = spring({ frame: t, fps, config: { damping: 8, mass: 0.5, stiffness: 160 } });
        const sx = interpolate(s, [0, 1], [0.35, 1]);
        const sy = interpolate(s, [0, 1], [2.3, 1]);
        const chispa = p.destacada ? spring({ frame: t - 6, fps, config: { damping: 12, mass: 0.4 } }) : 0;
        return (
          <span key={i} style={{ position: "relative", display: "inline-block", transformOrigin: "50% 100%", transform: `scale(${sx}, ${sy})`, opacity: Math.min(1, s * 4) }}>
            <TextoCromo texto={p.texto} tamano={tamano} iris={p.destacada} brillo={posicionBrillo(frame, e + 4)} />
            {p.destacada && t >= 6 && (
              <Estrella x={0} y={0} tamano={tamano * 0.9} escala={chispa * (0.8 + 0.2 * Math.sin(frame / 5))} giro={frame * 2} color="#FFFFFF" />
            )}
          </span>
        );
      })}
    </div>
  );
};

/** Botón «aqua» brillante (el plástico gel del 2000): degradé, reflejo arriba y borde claro. */
const Aqua: React.FC<{ children: React.ReactNode; tamano: number; escala?: number }> = ({ children, tamano, escala = 1 }) => (
  <div
    style={{
      position: "relative", padding: `${tamano * 0.18}px ${tamano * 0.6}px`, borderRadius: 999, transform: `scale(${escala})`,
      background: `linear-gradient(180deg, #A6FAFF 0%, #22C3FF 48%, #0A5FE0 52%, #3FD6FF 100%)`,
      boxShadow: `inset 0 0 0 4px rgba(255,255,255,0.7), 0 10px 0 ${NOCHE}`,
      fontFamily: INTER, fontWeight: 900, fontSize: tamano, lineHeight: 1, color: "#FFFFFF", letterSpacing: "0.02em", textTransform: "uppercase",
    }}
  >
    <div style={{ position: "absolute", left: "8%", right: "8%", top: 6, height: "42%", borderRadius: 999, background: "linear-gradient(180deg, rgba(255,255,255,0.85), rgba(255,255,255,0.1))" }} />
    <span style={{ position: "relative", textShadow: `0 4px 0 ${NOCHE}` }}>{children}</span>
  </div>
);

/** Foto en una ventana de borde cromado, con un velo magenta→cian (sin modos de mezcla). */
const FotoCromo: React.FC<{ imagen: Imagen }> = ({ imagen }) => {
  const t = encajar(useProporcion(imagen.src), 876, 596); // la ventana toma la forma de la foto
  const [ancho, alto] = [t.ancho + 24, t.alto + 24];
  return (
  // Quieta a propósito: moverla obliga a redibujar la foto en cada cuadro (regla de rapidez).
    <div style={{ position: "absolute", left: 540 - ancho / 2, top: 480 - alto / 2, width: ancho, height: alto, padding: 12, borderRadius: 48, background: CROMO, boxShadow: `14px 18px 0 ${MAGENTA}` }}>
      <div style={{ position: "relative", width: "100%", height: "100%", borderRadius: 38, overflow: "hidden", background: NOCHE }}>
        <Foto imagen={imagen} filtro="saturate(1.25) contrast(1.08)" caja={t} />
        <AbsoluteFill style={{ background: `linear-gradient(160deg, rgba(255,43,214,0.28), rgba(43,240,255,0.18))` }} />
      </div>
    </div>
  );
};

/** El contenido centrado en vertical en el espacio libre. */
const Centro: React.FC<{ arriba: number; abajo?: number; gap?: number; children: React.ReactNode }> = ({ arriba, abajo = 400, gap = 40, children }) => (
  <div style={{ position: "absolute", top: arriba, bottom: abajo, left: SEGURA.izq, right: SEGURA.izq, display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap }}>
    {children}
  </div>
);

/** Anillo de onda: un círculo que se expande y se apaga desde el golpe. */
const Onda: React.FC<{ en: number; y: number }> = ({ en, y }) => {
  const frame = useCurrentFrame();
  const t = frame - en;
  if (t < 0 || t > 20) return null;
  const r = interpolate(t, [0, 20], [80, 620]);
  return <div style={{ position: "absolute", left: ANCHO / 2 - r, top: y - r, width: r * 2, height: r * 2, borderRadius: "50%", border: `10px solid ${CIAN}`, opacity: interpolate(t, [0, 20], [0.9, 0]) }} />;
};

const Portada: React.FC<{ escena: EscenaPortada; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const golpe = alGolpe(usePulso(), 22, 26);
  const tamano = tamanoCromo(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 500 : 960, max: 170, min: 60, relacion: 0.82, interlineado: 1.3 });
  const t = frame - golpe;
  return (
    <AbsoluteFill>
      <Fondo baja={escena.imagen ? 150 : 0} />
      {escena.imagen && <FotoCromo imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 840 : 300} abajo={escena.imagen ? 560 : 600}>
        {efectoEn(guion, "titulo") ? (
          // R2: la letra con efecto en lugar del cromo (los textos grandes, según `efecto_en`).
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "titulo")!} alinear="center" retraso={-20}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, ANCHO - 2 * SEGURA.izq, escena.imagen ? 500 : 960, 170, 56)} />
        ) : (
          <Palabras texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={2} abreYa />
        )}
      </Centro>
      {t >= 0 && <Estrella x={ANCHO - 200} y={escena.imagen ? 820 : 330} tamano={140} escala={spring({ frame: t, fps: 30, config: { damping: 10, mass: 0.5 } })} giro={frame * 1.5} color={LIMA} />}
    </AbsoluteFill>
  );
};

const Frase: React.FC<{ escena: EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const tamano = tamanoCromo(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 480 : 920, max: 150, min: 56, relacion: 0.8, interlineado: 1.3 });
  return (
    <AbsoluteFill>
      <Fondo baja={escena.imagen ? 150 : 0} />
      {escena.imagen && <FotoCromo imagen={escena.imagen} />}
      <Centro arriba={escena.imagen ? 840 : 300} abajo={escena.imagen ? 560 : 600}>
        {efectoEn(guion, "titulo") ? (
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "titulo")!} alinear="center" retraso={4}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, ANCHO - 2 * SEGURA.izq, escena.imagen ? 480 : 920, 150, 56)} />
        ) : (
          <Palabras texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={4} />
        )}
      </Centro>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const llega = alGolpe(usePulso(), 24, 28);
  const avance = interpolate(frame, [2, llega], [0, 1], { ...limitar, easing: (t) => 1 - Math.pow(1 - t, 3) });
  const cuenta = contarHasta(avance, escena);
  const digitos = Math.max(2, largoNumero(escena));
  const tamNumero = Math.min(escena.imagen ? 230 : 440, Math.round(900 / (0.72 * digitos)));
  const golpe = spring({ frame: frame - llega, fps, config: { damping: 9, mass: 0.5 } });
  const latido = frame >= llega ? interpolate(golpe, [0, 1], [1.25, 1]) : 1;
  const tamano = tamanoCromo(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: escena.imagen ? 250 : 420, max: 104, min: 44, relacion: 0.8, interlineado: 1.3 });
  const yNumero = escena.imagen ? 970 : 620;
  return (
    <AbsoluteFill>
      <Fondo baja={escena.imagen ? 150 : 0} />
      {escena.imagen && <FotoCromo imagen={escena.imagen} />}
      <Onda en={llega} y={yNumero} />
      <Centro arriba={escena.imagen ? 850 : 280} abajo={escena.imagen ? 450 : 600} gap={36}>
        {efectoEn(guion, "cifra") ? (
          <TituloConEfecto texto={efectoEn(guion, "cifra") === "peluche" ? contarHasta(1, escena) : cuenta} efecto={efectoEn(guion, "cifra")!}
            alinear="center" retraso={2} numero tamano={Math.round(tamNumero * 1.15)} />
        ) : (
          <div style={{ transform: `skewX(-7deg) scale(${latido})` }}>
            <TextoCromo texto={cuenta} tamano={tamNumero} iris={frame >= llega} brillo={posicionBrillo(frame, llega)} estilo={{ fontVariantNumeric: "tabular-nums", letterSpacing: "-0.05em" }} />
          </div>
        )}
        {escena.unidad && <Aqua tamano={70} escala={frame >= llega ? interpolate(golpe, [0, 1], [0.4, 1]) : 0}>{escena.unidad}</Aqua>}
        <Palabras texto={escena.texto} destacar={escena.destacar} tamano={tamano} retraso={llega} />
      </Centro>
      {frame >= llega && [0, 1, 2].map((i) => (
        <Estrella key={i} x={[230, 860, 760][i] ?? 0} y={yNumero + ([-160, -60, 170][i] ?? 0)} tamano={[90, 70, 54][i] ?? 60} escala={spring({ frame: frame - llega - i * 3, fps, config: { damping: 11, mass: 0.4 } })} giro={frame * 2} color={[LIMA, "#FFFFFF", MAGENTA][i] ?? "#FFFFFF"} />
      ))}
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const pie = interpolate(frame, [40, 56], [0, 1], limitar);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const tamMarca = tamanoCromo(guion.marca, { ancho: ANCHO - 2 * SEGURA.izq, alto: 260, max: 190, min: 70, relacion: 0.82 });
  const tamano = tamanoCromo(escena, { ancho: ANCHO - 2 * SEGURA.izq, alto: 420, max: 112, min: 50, relacion: 0.8, interlineado: 1.3 });
  return (
    <AbsoluteFill>
      <Fondo />
      <Centro arriba={300} abajo={660} gap={80}>
        {efectoEn(guion, "cierre") ? (
          <>
            <TituloConEfecto texto={guion.marca} efecto={efectoEn(guion, "cierre")!} alinear="center" retraso={0}
              tamano={tamanoConEfecto(guion.marca, efectoEn(guion, "cierre")!, ANCHO - 2 * SEGURA.izq, 260, 220, 70)} />
            <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "cierre")!} alinear="center" retraso={10}
              tamano={tamanoConEfecto(escena, efectoEn(guion, "cierre")!, ANCHO - 2 * SEGURA.izq, 420, 130, 50)} />
          </>
        ) : (
          <>
            <Palabras texto={guion.marca} tamano={tamMarca} retraso={0} abreYa />
            <Palabras texto={escena.texto} destacar={escena.texto.split(" ").slice(-2).join(" ")} tamano={tamano} retraso={10} />
          </>
        )}
      </Centro>
      {/* Placa oscura: la atribución se lee sobre la grilla. */}
      <div style={{ position: "absolute", top: 1300, left: SEGURA.izq - 24, right: SEGURA.der, padding: "18px 24px", borderRadius: 20, background: "rgba(7,0,31,0.82)", boxShadow: `inset 0 0 0 2px rgba(43,240,255,0.5)`, fontFamily: MONO, color: "#E6EBFF", opacity: pie }}>
        <div style={{ fontSize: 28, letterSpacing: "0.12em" }}>{guion.atribucion}</div>
        {credito && <div style={{ marginTop: 10, fontSize: 24, letterSpacing: "0.08em" }}>{credito}</div>}
      </div>
    </AbsoluteFill>
  );
};

export const EscenaCromo: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "frase") return <Frase escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};

