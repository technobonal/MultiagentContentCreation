/**
 * ReelEnVivo.tsx — PO1-c5 (c5-6a) · Con «Reel» solo, la persona ve SOLO el Reel (pedido de Frank: «yo no quiero
 * que salga guion del Reel, solo el Reel»).
 *
 * Mientras los agentes escriben y verifican, la mesa de armado del video (la misma del Director) recibe cada escena
 * con su animación real y un globo dice qué hace el equipo. Cuando el equipo termina y pide la aprobación, entra el
 * reproductor con el Reel completo, en bucle, para mirarlo antes de aprobar. Por dentro sigue siendo el mismo flujo
 * verificado (los slides son el material de trabajo): acá no se ven.
 * Se carga aparte (Remotion pesa): solo lo baja quien pidió un Reel.
 * RV1: la mesa va a su propio ritmo (una escena por paso) aunque el equipo termine en 2 s, y «Saltar» lleva directo
 * al estreno.
 * RV3i: también arma el Reel pedido después desde un póster o un carrusel (`guion`, con su música); `estrenado` lo
 * muestra directo, sin repetir la construcción, al volver de otra pestaña.
 */
import { Player, type PlayerRef } from "@remotion/player";
import { ALTO, ANCHO, duracionTotal, FPS, type Guion } from "@video/guion";
import { planDeVideo } from "@video/sonido/sincronia";
import { Video } from "@video/Video";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { MesaArmado, TiraArmado } from "./MesaArmado.tsx";
import {
  accionDelPaso, accionReel, citaDeEscena, escenaEnCuadro, escenasVerificadas, esperaHastaElPaso, pasoDeEscena, pasosDelReel, reelArmandose, reelHasta, reelParaAprobar, tituloDelSello,
} from "./reelEnVivo.ts";
import { problemasDe } from "./useEstudioVideo.ts";

interface Props {
  estado: Estado;
  onEstreno?: (estrenado: boolean) => void;
  guion?: Guion;
  estrenado?: boolean;
  /** Cambia cada vez que se escucha una muestra de música: el video se pausa para no mezclarse. */
  pausa?: number;
}

export default function ReelEnVivo({ estado, onEstreno, guion, estrenado = false, pausa = 0 }: Props) {
  const reel = guion ?? reelArmandose(estado);
  const cita = (n: number) => citaDeEscena(estado, n, reel.escenas[n - 1]?.texto);
  const total = reel.escenas.length;
  const completo = reelParaAprobar(estado) && total > 0 && problemasDe(reel).length === 0;
  // RV1: cuántas escenas ya pasaron por la mesa (la última, `total + 1`, es el estreno).
  const [mostradas, setMostradas] = useState(estrenado ? pasosDelReel(total) : 0);
  const espera = esperaHastaElPaso(
    mostradas, total, completo, pasoDeEscena(reel, mostradas, cita(mostradas) !== null),
  );
  useEffect(() => {
    if (espera === null) return;
    const t = setTimeout(() => setMostradas((m) => m + 1), espera);
    return () => clearTimeout(t);
  }, [espera, mostradas]);
  const estreno = completo && mostradas >= pasosDelReel(total);
  const enMesa = reelHasta(reel, mostradas);
  // Tocar una miniatura lleva el video a esa escena (pedido de Frank); la que se está viendo queda marcada.
  const reproductor = useRef<PlayerRef>(null);
  const llegadas = useMemo(() => (estreno ? planDeVideo(reel).llegadas : []), [estreno, reel]);
  const [actual, setActual] = useState(0);
  useEffect(() => {
    const p = reproductor.current;
    if (!estreno || !p) return;
    const alAvanzar = (e: { detail: { frame: number } }) => setActual(escenaEnCuadro(llegadas, e.detail.frame));
    p.addEventListener("frameupdate", alAvanzar);
    return () => p.removeEventListener("frameupdate", alAvanzar);
  }, [estreno, llegadas]);
  useEffect(() => {
    if (pausa > 0) reproductor.current?.pause();
  }, [pausa]);
  const verEscena = (i: number) => {
    reproductor.current?.seekTo(llegadas[i] ?? 0);
    setActual(i);
    reproductor.current?.play();
  };
  // La aprobación espera al estreno (pedido de Frank, run_f9008d9c: salía antes de terminar el Reel).
  useEffect(() => {
    onEstreno?.(estreno);
  }, [estreno, onEstreno]);
  return (
    <div className="escenario-video reel-en-vivo">
      {estreno ? (
        <>
          <div className="reproductor-video estreno">
            <Player
              key={reel.musica?.pista ?? "sin-musica"} // otra música: arranca de nuevo con ella
              ref={reproductor}
              component={Video}
              inputProps={{ guion: reel }}
              compositionWidth={ANCHO}
              compositionHeight={ALTO}
              durationInFrames={duracionTotal(reel)}
              fps={FPS}
              controls
              loop
              autoPlay
              acknowledgeRemotionLicense
              style={{ width: "100%", height: "100%" }}
            />
          </div>
          {/* Completo: sin el hueco que espera otra escena, y las escenas se iluminan una tras otra. */}
          <TiraArmado armando={reel} cerrando verificadas={escenasVerificadas(estado, total, reel)} actual={actual} onElegir={verEscena} />
        </>
      ) : (
        <>
          <MesaArmado
            armando={enMesa}
            accion={accionDelPaso(mostradas, total, completo) ?? accionReel(estado)}
            cerrando={false}
            sello={cita(enMesa.escenas.length)}
            tituloSello={tituloDelSello(estado)}
          />
          <TiraArmado armando={enMesa} cerrando={false} verificadas={escenasVerificadas(estado, enMesa.escenas.length, reel)} />
          {completo && (
            <button type="button" className="boton boton--secundaria boton--chico reel-saltar" onClick={() => setMostradas(pasosDelReel(total))}>
              Saltar al Reel ⏭
            </button>
          )}
        </>
      )}
    </div>
  );
}
