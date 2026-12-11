/**
 * GaleriaVideo.tsx — RM1-b · Elegir el estilo del video y verlo en vivo (style picker con vista previa).
 *
 * Se carga aparte (React.lazy desde PanelVideo): Remotion solo baja cuando la persona llega a este panel.
 * Design thinking: cada estilo es una tarjeta con una miniatura REAL del video (no un dibujo genérico), así se elige
 * viendo el resultado. Debajo, el reproductor 9:16 en bucle con el estilo elegido; cambiar de tarjeta lo cambia al
 * instante. Las tarjetas son un grupo de radio (flechas del teclado, foco visible, blanco grande para el dedo).
 * Lo que se ve es lo que va a salir: el reproductor usa las MISMAS escenas que el render del MP4 (video/src).
 */
import { Player, Thumbnail } from "@remotion/player";
import { useMemo, useReducer, useState, type KeyboardEvent } from "react";
import { ALTO, ANCHO, duracionTotal, FPS, type Estilo } from "@video/guion";
import { Video } from "@video/Video";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import type { Estado } from "../timeline/types.ts";
import { validarGuion } from "../lib/validar.ts";
import { guionDesdeEstado } from "./guionDesdeEstado.ts";
import { reglasGuion } from "./reglasGuion.ts";
import { conRitmo, DIRECTOR_INICIAL, pedirGuionDirector, reducirDirector } from "./director.ts";
import { TarjetaDirector } from "./TarjetaDirector.tsx";

// Cuadro de la miniatura: la portada con el título ya entero.
const CUADRO_MINIATURA = 75;

export default function GaleriaVideo({ estado }: { estado: Estado }) {
  const [estilo, setEstilo] = useState<Estilo>(CATALOGO_ESTILOS[0]!.id);
  const guiones = useMemo(
    () => Object.fromEntries(CATALOGO_ESTILOS.map((f) => [f.id, guionDesdeEstado(estado, f.id)])),
    [estado],
  );
  // RM1-d3: el Director creativo (1 llamada) arma un guion para el estilo elegido; el automático queda de respaldo.
  const [director, despachar] = useReducer(reducirDirector, DIRECTOR_INICIAL);
  const delDirector = director.guion?.estilo === estilo ? director.guion : null;
  const guion = delDirector ?? guiones[estilo];

  function pedirAlDirector() {
    if (!estado.runId || director.fase === "trabajando") return;
    void pedirGuionDirector(estado.runId, estilo, conRitmo(despachar));
  }

  // Grupo de radio: las flechas mueven la elección y el foco (solo la tarjeta elegida entra en el orden de Tab).
  function alTeclear(e: KeyboardEvent<HTMLDivElement>) {
    const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (paso === 0) return;
    e.preventDefault();
    const i = CATALOGO_ESTILOS.findIndex((f) => f.id === estilo);
    const siguiente = CATALOGO_ESTILOS[(i + paso + CATALOGO_ESTILOS.length) % CATALOGO_ESTILOS.length]!;
    setEstilo(siguiente.id);
    e.currentTarget.querySelector<HTMLButtonElement>(`[data-estilo="${siguiente.id}"]`)?.focus();
  }
  if (!guion) return <p className="panel-video-ayuda">Todavía no hay textos para armar el video.</p>;
  // Contrato (contracts/video/guion.schema.json) + reglas cruzadas: un guion que no cumple no se muestra.
  const forma = validarGuion(guion);
  const problemas = forma.ok ? reglasGuion(guion) : forma.errores.map((e) => `${e.ruta}: ${e.mensaje}`);
  if (problemas.length > 0) {
    return (
      <p role="alert" className="panel-aprobacion-errores">
        No se pudo armar el video con este carrusel: {problemas[0]}
      </p>
    );
  }

  return (
    <>
      <div className="estilos-video" role="radiogroup" aria-label="Estilo del video" onKeyDown={alTeclear}>
        {CATALOGO_ESTILOS.map((f) => {
          const g = guiones[f.id];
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
              onClick={() => setEstilo(f.id)}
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
      <div className="director-acciones">
        <button
          type="button"
          className="boton boton--principal"
          onClick={pedirAlDirector}
          disabled={!estado.runId || director.fase === "trabajando"}
        >
          {director.fase === "trabajando" ? "El Director está armando el guion…" : "Que el Director lo arme"}
        </button>
        {delDirector && (
          <button type="button" className="boton boton--secundaria" onClick={() => despachar({ tipo: "reiniciar" })}>
            Volver al guion automático
          </button>
        )}
      </div>
      {director.fase !== "inactivo" && <TarjetaDirector estado={director} />}
      {director.fase === "error" && (
        <p role="alert" className="panel-aprobacion-errores">
          {director.motivos[0]} Seguís con el guion automático.
        </p>
      )}
      <div className="reproductor-video">
        <Player
          key={`${estilo}-${delDirector ? "director" : "auto"}`}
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
          style={{ width: "100%", aspectRatio: `${ANCHO} / ${ALTO}` }}
        />
      </div>
      <p className="panel-video-ayuda">
        {delDirector ? "Guion del Director creativo · " : "Guion automático · "}
        {guion.escenas.length} escenas · {Math.round(duracionTotal(guion) / FPS)} s · Reel 9:16. Exportar el MP4 llega
        en la próxima entrega.
      </p>
    </>
  );
}
