// Estilo «Póster plano»: formas geométricas, 3 colores y una sombra dura que se desliza
// (como un afiche serigrafiado). Todo es código determinista: el guion solo elige la escena.
import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { Foto } from "../comun/Foto";
import { creditoMusica } from "../sonido/biblioteca";
import type { Imagen } from "../guion";
import { efectoEn } from "../guion";
import type { Escena, EscenaCierre, EscenaDato, EscenaFrase, EscenaPortada, Guion } from "../guion";
import { INTER, MONO } from "../comun/fuentes";
import { marcaCorta, contarHasta, partirPalabras, tamanoNumero, tamanoQueEntra } from "../comun/texto";
import { entradasDePalabras } from "../sonido/pulso";
import { TituloConEfecto, tamanoConEfecto } from "../comun/TituloConEfecto";

const ROJO = "#C8102E";
const CREMA = "#F6E7CF";
const MARINO = "#13235B";
const ROSA = "rgba(224,105,122,0.85)";

// Zona segura de Reels: arriba la barra de la app, abajo el pie y a la derecha los botones.
const SEGURA = { arriba: 200, abajo: 420, izq: 90, der: 150 };

const useResorte = (retraso: number, amortiguacion = 14) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - retraso, fps, config: { damping: amortiguacion } });
};

// Palabras que suben desde una máscara; las destacadas reciben una barra que se pinta detrás.
const TituloMascara: React.FC<{
  texto: string;
  destacar?: string;
  retraso: number;
  color: string;
  colorDestacado: string;
  fondoDestacado: string;
  tamano: number;
}> = ({ texto, destacar, retraso, color, colorDestacado, fondoDestacado, tamano }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const palabras = partirPalabras(texto, destacar);
  const entradas = entradasDePalabras([], palabras.length, retraso, 4); // sin compás, pero siempre a tiempo
  return (
    <div style={{ display: "flex", flexWrap: "wrap", columnGap: tamano * 0.28, rowGap: tamano * 0.08 }}>
      {palabras.map((p, i) => {
        const avance = spring({ frame: frame - (entradas[i] ?? retraso), fps, config: { damping: 16 } });
        const barra = spring({ frame: frame - (entradas.at(-1) ?? retraso) - 10, fps, config: { damping: 20 } });
        return (
          <span
            key={i}
            // VL2b: marca para el láser del Director en la mesa de armado (no cambia el render del MP4).
            data-palabra=""
            data-avance={Math.min(1, avance).toFixed(2)}
            style={{ position: "relative", display: "inline-block", overflow: "hidden", padding: "0 6px" }}
          >
            {p.destacada && (
              <span
                style={{
                  position: "absolute",
                  inset: "8% 0",
                  background: fondoDestacado,
                  transform: `scaleX(${barra})`,
                  transformOrigin: "left",
                }}
              />
            )}
            <span
              style={{
                position: "relative",
                display: "inline-block",
                transform: `translateY(${(1 - avance) * 110}%)`,
                color: p.destacada && barra > 0.5 ? colorDestacado : color,
                fontFamily: INTER,
                fontWeight: 900,
                fontSize: tamano,
                lineHeight: 1,
                letterSpacing: "-0.03em",
                textTransform: "uppercase",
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

const Etiqueta: React.FC<{ texto: string; color: string }> = ({ texto, color }) => {
  const linea = useResorte(4, 30);
  return (
    <div style={{ position: "absolute", top: SEGURA.arriba, left: SEGURA.izq, display: "flex", alignItems: "center", gap: 20 }}>
      <div style={{ width: 90 * linea, height: 6, background: color }} />
      <span style={{ fontFamily: MONO, fontSize: 30, letterSpacing: "0.3em", color, opacity: linea, textTransform: "uppercase" }}>
        {marcaCorta(texto)}
      </span>
    </div>
  );
};

// La «torre» de bloques: los timeboxes apilados, con su sombra rosa desplazada.
const Torre: React.FC<{ color: string; sombra?: boolean }> = ({ color, sombra }) => {
  const bloques = [
    { ancho: 380, retraso: 10 },
    { ancho: 290, retraso: 16 },
    { ancho: 200, retraso: 22 },
  ];
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return (
    <div
      style={{
        position: "absolute",
        bottom: 0,
        left: "50%",
        display: "flex",
        flexDirection: "column-reverse",
        alignItems: "center",
        gap: 14,
        transform: "translateX(-50%)",
        filter: sombra ? "blur(3px)" : undefined,
      }}
    >
      {bloques.map((b, i) => {
        const s = spring({ frame: frame - b.retraso, fps, config: { damping: 12 } });
        return (
          <div
            key={i}
            style={{
              width: b.ancho,
              height: 120,
              background: color,
              borderRadius: i === bloques.length - 1 ? "60px 60px 0 0" : 0,
              transform: `translateY(${(1 - s) * 520}px)`,
            }}
          />
        );
      })}
    </div>
  );
};

// F1 · Foto en duotono: en blanco y negro con contraste y teñida de un color de la paleta (el póster no se rompe).
// Va en un círculo: la foto entera entra en `zona`.
const FotoDuotono: React.FC<{ imagen: Imagen; tinte: string; diametro: number; zona: { x: number; y: number; ancho: number; alto: number }; siempreEntera?: boolean }> = ({ imagen, tinte, diametro, zona, siempreEntera }) => (
  <>
    <Foto imagen={imagen} filtro="grayscale(1) contrast(1.25) brightness(1.05)" caja={{ ancho: diametro, alto: diametro }} zona={zona} centrada siempreEntera={siempreEntera} />
    <div style={{ position: "absolute", inset: 0, background: tinte, mixBlendMode: "multiply", opacity: 0.75 }} />
  </>
);

const Portada: React.FC<{ escena: EscenaPortada | EscenaFrase; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const circulo = useResorte(0, 15);
  const deslizSombra = interpolate(frame, [0, 100], [-170, -70], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  return (
    <AbsoluteFill style={{ background: ROJO }}>
      <div
        style={{
          position: "absolute",
          width: 960,
          height: 960,
          left: 60,
          top: 300,
          borderRadius: "50%",
          background: CREMA,
          overflow: "hidden",
          transform: `scale(${circulo})`,
        }}
      >
        {escena.imagen ? (
          <FotoDuotono imagen={escena.imagen} tinte={ROJO} diametro={960} zona={{ x: 60, y: 150, ancho: 840, alto: 660 }} />
        ) : (
          <>
            <div style={{ position: "absolute", inset: 0, transform: `translateX(${deslizSombra}px)` }}>
              <Torre color={ROSA} sombra />
            </div>
            <Torre color={MARINO} />
          </>
        )}
      </div>
      <Etiqueta texto={guion.marca} color={CREMA} />
      <div style={{ position: "absolute", top: 1300, left: SEGURA.izq, right: SEGURA.der }}>
        {efectoEn(guion, "titulo") ? (
          // R1: la frase entera con el efecto elegido (misma caja; Bebas angosta deja la letra más grande).
          <TituloConEfecto
            texto={escena.texto}
            efecto={efectoEn(guion, "titulo")!}
            retraso={18}
            fondo={ROJO}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "titulo")!, 1080 - SEGURA.izq - SEGURA.der, 1700 - 1300, 150, 40)}
          />
        ) : (
          <TituloMascara
            texto={escena.texto}
            destacar={escena.destacar}
            retraso={18}
            color={CREMA}
            colorDestacado={MARINO}
            fondoDestacado={CREMA}
            // Caja: desde top 1300; una frase larga puede bajar hasta 1700 antes que salirse (letra mínima 40).
            tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 1700 - 1300, max: 92, min: 40, relacion: 0.58 })}
          />
        )}
      </div>
    </AbsoluteFill>
  );
};

const Dato: React.FC<{ escena: EscenaDato; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const circulo = useResorte(0, 15);
  const tamNumero = tamanoNumero(escena, 930, 560);
  const topNumero = 300 + (560 - tamNumero); // apoyado sobre la unidad, tenga las cifras que tenga
  const cuenta = contarHasta(
    interpolate(frame, [6, 40], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) }),
    escena,
  );
  const sombraX = interpolate(frame, [0, 110], [70, 26], { extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const unidad = useResorte(30, 20);
  const franjas = [420, 300, 180];
  const numeroEstilo: React.CSSProperties = {
    position: "absolute",
    fontFamily: INTER,
    fontWeight: 900,
    fontSize: tamNumero,
    lineHeight: 1,
    letterSpacing: "-0.06em",
    fontVariantNumeric: "tabular-nums",
  };
  return (
    <AbsoluteFill style={{ background: CREMA }}>
      <div
        style={{
          position: "absolute",
          width: 900,
          height: 900,
          left: 470,
          top: -170,
          borderRadius: "50%",
          background: ROJO,
          overflow: "hidden",
          transform: `scale(${circulo})`,
        }}
      >
        {/* De este círculo solo se ve su parte de abajo a la izquierda. */}
        {escena.imagen && <FotoDuotono imagen={escena.imagen} tinte={ROJO} diametro={900} zona={{ x: 90, y: 250, ancho: 500, alto: 400 }} siempreEntera />}
      </div>
      <Etiqueta texto={guion.marca} color={MARINO} />
      {efectoEn(guion, "cifra") ? (
        // R2: la cifra gigante con la letra del Reel (Bebas es más angosta: entra en la misma caja).
        <div style={{ position: "absolute", top: topNumero, left: SEGURA.izq }}>
          <TituloConEfecto texto={efectoEn(guion, "cifra") === "peluche" ? contarHasta(1, escena) : cuenta} efecto={efectoEn(guion, "cifra")!} tamano={tamNumero} retraso={4} numero fondo={CREMA} />
        </div>
      ) : (
        <>
          <div aria-hidden="true" style={{ ...numeroEstilo, top: topNumero + 24, left: SEGURA.izq + sombraX, color: ROSA, filter: "blur(2px)" }}>{cuenta}</div>
          <div style={{ ...numeroEstilo, top: topNumero, left: SEGURA.izq, color: MARINO }}>{cuenta}</div>
        </>
      )}
      <div
        style={{
          position: "absolute",
          top: 880,
          left: SEGURA.izq + 12,
          fontFamily: MONO,
          fontSize: 64,
          letterSpacing: "0.35em",
          color: ROJO,
          textTransform: "uppercase",
          opacity: unidad,
          transform: `translateX(${(1 - unidad) * -40}px)`,
        }}
      >
        {escena.unidad}
      </div>
      <div style={{ position: "absolute", top: 1010, left: SEGURA.izq, right: SEGURA.der }}>
        <TituloMascara
          texto={escena.texto}
          destacar={escena.destacar}
          retraso={22}
          color={MARINO}
          colorDestacado={CREMA}
          fondoDestacado={ROJO}
          tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 400, max: 58, min: 38 })}
        />
      </div>
      <div style={{ position: "absolute", top: 1430, left: 0, display: "flex", flexDirection: "column", gap: 16 }}>
        {franjas.map((ancho, i) => {
          const s = spring({ frame: frame - 40 - i * 5, fps: 30, config: { damping: 18 } });
          return <div key={i} style={{ width: ancho * s, height: 16, background: MARINO }} />;
        })}
      </div>
    </AbsoluteFill>
  );
};

const Cierre: React.FC<{ escena: EscenaCierre; guion: Guion }> = ({ escena, guion }) => {
  const frame = useCurrentFrame();
  const circulo = useResorte(0, 12);
  const latido = 1 + Math.sin(frame / 9) * 0.015;
  const sombraX = interpolate(frame, [0, 90], [40, 14], { extrapolateRight: "clamp" });
  const pie = useResorte(40, 30);
  const credito = creditoMusica(guion.musica?.pista); // CC BY: la licencia exige el crédito
  const marca: React.CSSProperties = {
    position: "absolute",
    inset: "190px 70px",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center",
    lineHeight: 1.05,
    fontFamily: INTER,
    fontWeight: 900,
    fontSize: tamanoQueEntra(guion.marca, { ancho: 640, alto: 380, max: 150, min: 48 }),
    letterSpacing: "-0.04em",
  };
  return (
    <AbsoluteFill style={{ background: MARINO }}>
      <div
        style={{
          position: "absolute",
          width: 780,
          height: 780,
          left: 150,
          top: 320,
          borderRadius: "50%",
          background: CREMA,
          transform: `scale(${circulo * latido})`,
          overflow: "hidden",
        }}
      >
        {efectoEn(guion, "cierre") ? (
          // R2: la marca gigante del cierre con la letra del Reel.
          <div style={{ position: "absolute", top: 250, width: "100%", display: "flex", justifyContent: "center" }}>
            <TituloConEfecto texto={guion.marca} efecto={efectoEn(guion, "cierre")!} alinear="center" fondo={CREMA} retraso={6}
              tamano={tamanoConEfecto(guion.marca, efectoEn(guion, "cierre")!, 500, 220, 180, 70)} />
          </div>
        ) : (
          <>
            <div style={{ ...marca, color: ROSA, transform: `translate(${sombraX}px, 14px)`, filter: "blur(2px)" }}>{guion.marca}</div>
            <div style={{ ...marca, color: ROJO }}>{guion.marca}</div>
          </>
        )}
      </div>
      <div style={{ position: "absolute", top: 1220, left: SEGURA.izq, right: SEGURA.der, display: "flex", justifyContent: "center" }}>
        {efectoEn(guion, "cierre") ? (
          <TituloConEfecto texto={escena.texto} efecto={efectoEn(guion, "cierre")!} alinear="center" fondo={MARINO} retraso={14}
            tamano={tamanoConEfecto(escena, efectoEn(guion, "cierre")!, 1080 - SEGURA.izq - SEGURA.der, 140, 84, 40)} />
        ) : (
          <TituloMascara texto={escena.texto} retraso={14} color={CREMA} colorDestacado={MARINO} fondoDestacado={CREMA} tamano={tamanoQueEntra(escena, { ancho: 1080 - SEGURA.izq - SEGURA.der, alto: 150, max: 76, min: 40 })} />
        )}
      </div>
      <div
        style={{
          position: "absolute",
          top: 1440,
          width: "100%",
          textAlign: "center",
          fontFamily: MONO,
          fontSize: 28,
          letterSpacing: "0.12em",
          color: CREMA,
          opacity: pie * 0.75,
        }}
      >
        {guion.atribucion}
      </div>
      {credito && (
        <div
          style={{
            position: "absolute",
            top: 1490,
            width: "100%",
            textAlign: "center",
            fontFamily: MONO,
            fontSize: 24,
            letterSpacing: "0.08em",
            color: CREMA,
            opacity: pie * 0.75,
          }}
        >
          {credito}
        </div>
      )}
    </AbsoluteFill>
  );
};

export const EscenaPosterPlano: React.FC<{ escena: Escena; guion: Guion }> = ({ escena, guion }) => {
  if (escena.tipo === "portada" || escena.tipo === "frase") return <Portada escena={escena} guion={guion} />;
  if (escena.tipo === "dato") return <Dato escena={escena} guion={guion} />;
  return <Cierre escena={escena} guion={guion} />;
};
