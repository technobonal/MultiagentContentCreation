/**
 * MesaArmado.tsx — VL2a · El video armándose en vivo mientras el Director trabaja (como el lienzo del carrusel).
 *
 * Ocupa el lugar del reproductor: cada escena que llega del Director entra con SU animación real (se reproduce sola,
 * con los mismos componentes del video final), y debajo la tira se llena con una miniatura por escena más un hueco
 * que late esperando la siguiente. Antes de la primera escena, el lienzo vacío con su grilla.
 * Accesible: una región aria-live anuncia «Escena N lista: tipo».
 * VL2b: el avatar del Director (UN solo personaje) trabaja sobre la mesa con un globo que dice qué hace ahora y la
 * herramienta del rol en la mano. Con cada escena nueva (señal real) vuela hasta el texto y lo «escribe» con un láser.
 * F2: si la escena trae la foto que eligió el Director, el láser primero la imprime y después escribe las palabras.
 * DM1: cuando el Director elige la música, vuela a su tarjeta y la imprime con el láser antes del cierre.
 * VL2c: cuando llega el guion, el cierre: el Director festeja, la tira se ilumina y luego entra el reproductor.
 */
import { Player, Thumbnail, type PlayerRef } from "@remotion/player";
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { ALTO, ANCHO, duracionTotal, FPS, type Escena, type Guion } from "@video/guion";
import { Video } from "@video/Video";
import { Avatar } from "../lienzo/avatares.tsx";
import { GESTO, NOMBRE_ROL, type AccionEnMesa } from "./director.ts";
import { LaserDirector, palabrasDelVideo } from "./LaserDirector.tsx";
import { FOTO_DESDE_MS, FOTO_DURA_MS, FOTO_FIN_MS, finDeEscritura, pisaAlguna, rolDePalabra } from "./laser.ts";
import { pistaPorId } from "@video/sonido/biblioteca";
import { nombreAnimo, segundosPorGolpe } from "./musica.ts";

const NOMBRE_TIPO: Record<Escena["tipo"], string> = { portada: "Portada", frase: "Frase", dato: "Dato", cierre: "Cierre" };
// Cuadro de la miniatura: la escena ya entró (las escenas duran 2 s o más).
const CUADRO_MINIATURA = 45;

/** Cuadro de reposo de una escena: ya entró todo (las palabras llegan en ~2,5 s) y todavía no se va. */
export const cuadroQuieto = (duracion: number): number => Math.max(0, Math.min(75, Math.floor(duracion * 0.6)));

const soloEscena = (guion: Guion, escena: Escena): Guion => ({ ...guion, escenas: [escena] });

export function MesaArmado({
  armando,
  accion,
  cerrando,
  musica = null,
  sello = null,
  tituloSello = "Verificado en la fuente",
  encima = null,
}: {
  armando: Guion;
  accion: AccionEnMesa | null;
  cerrando: boolean;
  /** DM1: la pista que eligió el Director (se imprime en una tarjeta antes del cierre). */
  musica?: string | null;
  /** RV2: el pedacito de la cita que respalda la escena que está en la mesa (null = sin sello). */
  sello?: string | null;
  /** El título del sello en el idioma del Reel. */
  tituloSello?: string;
  /** DR1: lo que tapa la mesa al empezar (la vista del diseño elegido, que se desvanece). */
  encima?: ReactNode;
}) {
  const { escenas } = armando;
  const n = escenas.length;
  const ultima = escenas[n - 1];
  const lado = n % 2 ? "derecha" : "izquierda";
  const mesa = useRef<HTMLDivElement>(null);
  const mano = useRef<HTMLSpanElement>(null);
  const reproductor = useRef<PlayerRef>(null);
  // RV3: el Director vuela con cada palabra y la trabaja con un rol distinto (guion, motion, ritmo…).
  const piloto = useRef<HTMLDivElement>(null);
  const [palabra, setPalabra] = useState<{ indice: number; texto: string } | null>(null);
  const alPalabra = useCallback((indice: number, texto: string) => setPalabra({ indice, texto }), []);
  const clave = `${n}-${ultima?.texto ?? ""}`;
  const duracion = ultima ? duracionTotal(soloEscena(armando, ultima)) : 0;
  // F2: con la foto que eligió el Director, la escena arranca en pausa: primero el láser imprime la foto y recién
  // después se reproduce (las palabras). Sin foto, arranca sola como siempre.
  const hayFoto = ultima !== undefined && "imagen" in ultima && Boolean(ultima.imagen);
  useEffect(() => setPalabra(null), [clave]);
  const rol = palabra ? rolDePalabra(palabra.indice) : null;
  useEffect(() => {
    if (!hayFoto) return;
    const t = setTimeout(() => reproductor.current?.play(), FOTO_FIN_MS);
    return () => clearTimeout(t);
  }, [clave, hayFoto]);
  // VL2c: si el Director tarda en la escena siguiente (o en el cierre), la mesa no queda vacía: al terminar, la
  // escena vuelve a un cuadro con todo a la vista y se queda quieta ahí.
  useEffect(() => {
    const r = reproductor.current;
    if (!r) return;
    const alTerminar = () => r.seekTo(cuadroQuieto(duracion));
    r.addEventListener("ended", alTerminar);
    return () => r.removeEventListener("ended", alTerminar);
  }, [clave, duracion]);
  return (
    <div ref={mesa} className="mesa-armado reproductor-video" data-cierre={cerrando || undefined}>
      {ultima ? (
        <Player
          // Cada escena nueva (o cambiada por un reintento) vuelve a entrar desde el cuadro 0.
          key={`${n}-${ultima.texto}`}
          ref={reproductor}
          className="mesa-player"
          component={Video}
          inputProps={{ guion: soloEscena(armando, ultima) }}
          compositionWidth={ANCHO}
          compositionHeight={ALTO}
          durationInFrames={duracion}
          fps={FPS}
          autoPlay={!hayFoto}
          acknowledgeRemotionLicense
          style={{ width: "100%", height: "100%" }}
        />
      ) : (
        <div className="mesa-vacia" aria-hidden="true" />
      )}
      {encima}
      {sello && ultima && (
        // Primero se escribe y después se sella: antes, el Director y su globo tapaban la cita mientras escribían.
        <SelloEscena key={`sello-${clave}`} mesaRef={mesa} titulo={tituloSello} cita={sello} desdeMs={finDeEscritura(hayFoto)} />
      )}
      {musica && <TarjetaMusica pista={musica} />}
      {accion && n > 0 && !musica && (
        <LaserDirector key={`laser-${clave}`} mesaRef={mesa} manoRef={mano} hayFoto={hayFoto} pilotoRef={piloto} onPalabra={alPalabra} />
      )}
      {accion && musica && !cerrando && (
        <LaserDirector key={`laser-musica-${musica}`} mesaRef={mesa} manoRef={mano} hayFoto={false} musica />
      )}
      {accion && (
        // Con cada escena (key) el Director vuela hasta el texto, dispara el láser y vuelve a su lado de la mesa.
        // RV3: con palabras, el vuelo lo maneja el láser cuadro a cuadro (sigue la letra); con la música, el vuelo fijo.
        <div
          key={`${n}-${musica ?? ""}`}
          ref={piloto}
          className={n > 0 && musica ? "director-en-mesa volando" : "director-en-mesa"}
          data-lado={lado}
          data-escribe={rol ? "" : undefined}
          aria-hidden="true"
        >
          <span ref={mano} className="director-en-mesa-avatar avatar-cuerpo avatar-activo" data-accion={rol ? GESTO[rol] : accion.gesto}>
            <Avatar agente="director_creativo" herramienta={rol ?? accion.herramienta} tamano={48} />
          </span>
          <span className="director-en-mesa-globo">
            {rol && palabra?.texto ? `${NOMBRE_ROL[rol]}: «${palabra.texto}»` : accion.texto}
          </span>
        </div>
      )}
      <p className="solo-lector" aria-live="polite">
        {cerrando
          ? "Video listo. Empieza a reproducirse."
          : ultima
            ? `Escena ${n} lista: ${NOMBRE_TIPO[ultima.tipo]}${sello ? `. Verificada en la fuente: ${sello}` : ""}`
            : "El Director está pensando el guion…"}
      </p>
    </div>
  );
}

/**
 * RV2 · El sello de la escena. Si con la cita taparía un renglón (una fecha larga en Garabato llega casi hasta abajo),
 * queda solo «✓ Verificado en la fuente». Se mide cuando las palabras ya están en su lugar, justo antes de mostrarlo.
 */
function SelloEscena({ mesaRef, titulo, cita, desdeMs }: { mesaRef: RefObject<HTMLDivElement | null>; titulo: string; cita: string; desdeMs: number }) {
  const sello = useRef<HTMLParagraphElement>(null);
  const [compacto, setCompacto] = useState(false);
  useEffect(() => {
    const caja = (r: DOMRect) => ({ x: r.left, y: r.top, ancho: r.width, alto: r.height });
    const t = setTimeout(() => {
      if (!sello.current || !mesaRef.current) return;
      const palabras = palabrasDelVideo(mesaRef.current).map((p) => caja(p.medir.getBoundingClientRect()));
      setCompacto(pisaAlguna(caja(sello.current.getBoundingClientRect()), palabras));
    }, desdeMs - 50);
    return () => clearTimeout(t);
  }, [mesaRef, desdeMs]);
  return (
    <p ref={sello} className="sello-escena" data-compacto={compacto || undefined} style={{ animationDelay: `${desdeMs}ms` }}>
      <span className="sello-escena-marca">✓ {titulo}</span>
      {!compacto && <q>{cita}</q>}
    </p>
  );
}

/**
 * DM1 · La pista que eligió el Director, impresa por el láser (se revela de izquierda a derecha al mismo ritmo).
 * El ecualizador late a SU tempo real (los golpes medidos, los mismos con los que se sincroniza el video).
 */
function TarjetaMusica({ pista }: { pista: string }) {
  const ficha = pistaPorId(pista);
  if (!ficha) return null;
  const golpe = segundosPorGolpe(ficha);
  return (
    <div
      className="tarjeta-musica"
      data-musica=""
      aria-hidden="true"
      style={{ animationDelay: `${FOTO_DESDE_MS}ms`, animationDuration: `${FOTO_DURA_MS}ms` } as CSSProperties}
    >
      <span className="tarjeta-musica-eq">
        {[0, 1, 2, 3, 4].map((i) => (
          // Sube y baja (alternate) en UN golpe: medio golpe por tramo.
          <span key={i} style={{ animationDuration: `${golpe / 2}s`, animationDelay: `${-(i * golpe) / 5}s` }} />
        ))}
      </span>
      <span className="tarjeta-musica-texto">
        <strong>{ficha.titulo}</strong>
        <span>
          {nombreAnimo(ficha.animo)} · {Math.round(60 / golpe)} BPM
        </span>
      </span>
    </div>
  );
}

/** Con `onElegir` (el Reel ya estrenado) cada miniatura es un botón que lleva el video a su escena; `actual` es la que se ve. */
export function TiraArmado({
  armando, cerrando, verificadas, actual, onElegir,
}: { armando: Guion; cerrando: boolean; verificadas?: ReadonlySet<number>; actual?: number; onElegir?: (indice: number) => void }) {
  return (
    <ol className="tira-armado" aria-label={onElegir ? "Escenas del Reel" : "Escenas armadas"} data-cierre={cerrando || undefined} data-tocable={onElegir ? true : undefined}>
      {armando.escenas.map((escena, i) => {
        const contenido = (
          <>
            <span className="escena-armada-miniatura">
              <Thumbnail
                component={Video}
                inputProps={{ guion: soloEscena(armando, escena) }}
                compositionWidth={ANCHO}
                compositionHeight={ALTO}
                durationInFrames={duracionTotal(soloEscena(armando, escena))}
                fps={FPS}
                frameToDisplay={CUADRO_MINIATURA}
                style={{ width: "100%", height: "100%" }}
              />
              {verificadas?.has(i + 1) && <span className="escena-verificada" role="img" aria-label="verificada">✓</span>}
            </span>
            <span className="escena-armada-texto">
              {i + 1}<span className="escena-punto"> · </span><span className="escena-tipo">{NOMBRE_TIPO[escena.tipo]}</span>
            </span>
          </>
        );
        return (
          // VL2c: en el cierre se iluminan una tras otra (el retraso escalonado lo pone --i).
          <li key={`${i}-${escena.texto}`} className="escena-armada" style={{ "--i": i } as CSSProperties} data-verificada={verificadas?.has(i + 1) || undefined}>
            {onElegir ? (
              <button type="button" className="escena-boton" aria-current={i === actual || undefined} title="Ver esta escena" onClick={() => onElegir(i)}>
                {contenido}
              </button>
            ) : contenido}
          </li>
        );
      })}
      {!cerrando && (
        <li className="escena-hueco" aria-hidden="true">
          <span className="escena-armada-miniatura" />
        </li>
      )}
    </ol>
  );
}
