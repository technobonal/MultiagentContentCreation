/**
 * GaleriaVideo.tsx — LZ1 · Escenario del video: ocupa el lugar del lienzo cuando la pieza activa es «Video».
 *
 * Se carga aparte (React.lazy desde PanelVideo): Remotion solo baja cuando la persona elige «Video».
 * Mismas zonas que el carrusel (patrón de escenario único): arriba el reproductor 9:16 con el alto del lienzo,
 * debajo la tira de estilos (donde el carrusel tiene sus miniaturas) y al final las acciones. Cada estilo es una
 * tarjeta con una miniatura REAL del video; las tarjetas son un grupo de radio (flechas, foco visible, blanco grande).
 * Lo que se ve es lo que va a salir: el reproductor usa las MISMAS escenas que el render del MP4 (video/src).
 */
import { Player, Thumbnail, type PlayerRef } from "@remotion/player";
import { useRef, type KeyboardEvent } from "react";
import { ALTO, ANCHO, duracionTotal, FPS } from "@video/guion";
import { Video } from "@video/Video";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { AvisosReel } from "./AvisosReel.tsx";
import { enCurso, textoBoton } from "./mp4.ts";
import { textoVence } from "./vencimiento.ts";
import SelectorMusica from "./SelectorMusica.tsx";
import { MesaArmado, TiraArmado } from "./MesaArmado.tsx";
import { accionEnMesa } from "./director.ts";

// Cuadro de la miniatura: la portada con el título ya entero.
const CUADRO_MINIATURA = 75;

export default function GaleriaVideo({ video }: { video: EstudioVideo }) {
  const {
    estilo,
    elegirEstilo,
    automaticos,
    guion,
    delDirector,
    problemas,
    director,
  } = video;
  const reproductor = useRef<PlayerRef>(null);

  // Grupo de radio: las flechas mueven la elección y el foco (solo la tarjeta elegida entra en el orden de Tab).
  function alTeclear(e: KeyboardEvent<HTMLDivElement>) {
    const paso =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    if (paso === 0) return;
    e.preventDefault();
    const i = CATALOGO_ESTILOS.findIndex((f) => f.id === estilo);
    const siguiente =
      CATALOGO_ESTILOS[
        (i + paso + CATALOGO_ESTILOS.length) % CATALOGO_ESTILOS.length
      ]!;
    elegirEstilo(siguiente.id);
    e.currentTarget
      .querySelector<HTMLButtonElement>(`[data-estilo="${siguiente.id}"]`)
      ?.focus();
  }

  if (!guion)
    return (
      <p className="panel-video-ayuda">
        Todavía no hay textos para armar el video.
      </p>
    );
  // Contrato (contracts/video/guion.schema.json) + reglas cruzadas: un guion que no cumple no se muestra.
  if (problemas.length > 0) {
    return (
      <p role="alert" className="panel-aprobacion-errores">
        No se pudo armar el video con este carrusel: {problemas[0]}
      </p>
    );
  }

  return (
    <div className="escenario-video">
      {/* VL2a: mientras el Director trabaja, la mesa de armado ocupa el lugar del reproductor. */}
      {video.armando ? (
        <MesaArmado
          armando={video.armando}
          accion={accionEnMesa(director, video.pista !== null || director.musica !== null)}
          cerrando={director.cerrando}
          musica={director.musica}
        />
      ) : (
        // VL2c: recién salido de la mesa (se monta de nuevo), el video del Director entra con su estreno de luz.
        <div className={delDirector ? "reproductor-video estreno" : "reproductor-video"}>
          <Player
            // Cambiar de estilo, de guion o de pista vuelve a empezar desde el principio (con el compás nuevo).
            key={`${estilo}-${delDirector ? "director" : "auto"}-${video.pista?.id ?? "sin-musica"}`}
            ref={reproductor}
            component={Video}
            inputProps={{ guion }}
            compositionWidth={ANCHO}
            compositionHeight={ALTO}
            durationInFrames={duracionTotal(guion)}
            fps={FPS}
            controls
            loop
            autoPlay
            acknowledgeRemotionLicense
            style={{ width: "100%", height: "100%" }}
          />
        </div>
      )}

      {video.armando ? (
        <TiraArmado armando={video.armando} cerrando={director.cerrando} />
      ) : (
        <div
          className="estilos-video"
          role="radiogroup"
          aria-label="Estilo del video"
          onKeyDown={alTeclear}
        >
          {CATALOGO_ESTILOS.map((f) => {
            const g = automaticos[f.id];
            const elegido = f.id === estilo;
            return (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={elegido}
                tabIndex={elegido ? 0 : -1}
                data-estilo={f.id}
                className={elegido ? "estilo-video elegido" : "estilo-video"}
                onClick={() => elegirEstilo(f.id)}
              >
                {g && (
                  // El contenedor fija el tamaño: sin él, la miniatura se dibujaba a tamaño real y tapaba el lienzo.
                  <span className="estilo-video-miniatura">
                    <Thumbnail
                      component={Video}
                      inputProps={{ guion: g }}
                      compositionWidth={ANCHO}
                      compositionHeight={ALTO}
                      durationInFrames={duracionTotal(g)}
                      fps={FPS}
                      frameToDisplay={CUADRO_MINIATURA}
                      style={{ width: "100%", height: "100%" }}
                    />
                  </span>
                )}
                <span className="estilo-video-texto">
                  <span className="estilo-video-nombre">{f.nombre}</span>
                  <span className="estilo-video-detalle">{f.descripcion}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      <SelectorMusica
        pista={video.pista}
        sugerida={video.sugerida}
        elegir={video.elegirMusica}
        alEscuchar={() => reproductor.current?.pause()}
      />

      <div className="director-acciones">
        <button
          type="button"
          className="boton boton--principal"
          onClick={video.pedirAlDirector}
          disabled={director.fase === "trabajando"}
        >
          {director.fase === "trabajando"
            ? "El Director está armando el guion…"
            : "Que el Director lo arme"}
        </button>
        {delDirector && (
          <button
            type="button"
            className="boton boton--secundaria"
            onClick={video.volverAlAutomatico}
          >
            Volver al guion automático
          </button>
        )}
        <button
          type="button"
          className="boton boton--secundaria boton-mp4"
          onClick={video.descargarMp4}
          disabled={enCurso(video.mp4) || director.fase === "trabajando"}
          aria-describedby="ayuda-mp4"
        >
          <span aria-hidden="true">⬇</span> {textoBoton(video.mp4)}
        </button>
        <span className="panel-video-ayuda">
          {delDirector ? "Guion del Director" : "Guion automático"} ·{" "}
          {guion.escenas.length} escenas ·{" "}
          {Math.round(duracionTotal(guion) / FPS)} s · Reel 9:16
        </span>
      </div>
      {enCurso(video.mp4) && (
        <progress
          className="progreso-mp4"
          max={100}
          value={video.mp4.fase === "progreso" ? video.mp4.pct : undefined}
          aria-label="Avance del render del video"
        />
      )}
      <p id="ayuda-mp4" className="panel-video-ayuda">
        {video.mp4.fase === "listo"
          ? `Listo: el MP4 (1080×1920, H.264) ya se bajó. Súbelo directo a Reels. ${textoVence(video.mp4.vence)}`.trim()
          : "El MP4 se arma en el servidor con este mismo guion: tarda entre 30 s y 1 min."}
      </p>
      {video.mp4.fase === "listo" && (
        <AvisosReel avisos={video.mp4.avisos} comoArreglarlo="Prueba con otro estilo o con un texto más corto en esa escena." />
      )}
      {video.mp4.fase === "error" && (
        <p role="alert" className="panel-aprobacion-errores">
          {video.mp4.motivos[0]}
        </p>
      )}
      {director.fase === "error" && (
        <p role="alert" className="panel-aprobacion-errores">
          {director.motivos[0]} Sigues con el guion automático.
        </p>
      )}
    </div>
  );
}
