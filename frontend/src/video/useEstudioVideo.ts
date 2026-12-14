/**
 * useEstudioVideo.ts — LZ1 · Estado del video en el escenario único (sin Remotion: liviano).
 *
 * Lo comparten el escenario central (reproductor, tira de estilos, acciones) y la columna «Equipo» (el Director
 * con sus chips), por eso vive arriba de los dos. El estado sobrevive al cambiar entre Carrusel y Video.
 */
import { useMemo, useReducer, useState } from "react";
import type { Estilo, Guion } from "@video/guion";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import type { Estado } from "../timeline/types.ts";
import { validarGuion } from "../lib/validar.ts";
import { conFotosDelLienzo, guionDesdeEstado } from "./guionDesdeEstado.ts";
import { reglasGuion } from "./reglasGuion.ts";
import { useDescargaMp4, type EstadoRender } from "./mp4.ts";
import { conRitmo, DIRECTOR_INICIAL, pedirGuionDirector, reducirDirector, type EstadoDirector } from "./director.ts";
import type { Pista } from "@video/sonido/biblioteca";
import { conMusica, pistaElegida, SUGERIDA, type EleccionMusica } from "./musica.ts";

export interface EstudioVideo {
  readonly estilo: Estilo;
  readonly elegirEstilo: (e: Estilo) => void;
  /** Guion automático por estilo (miniaturas de la tira). */
  readonly automaticos: Readonly<Partial<Record<Estilo, Guion | null>>>;
  /** El guion que se reproduce: el del Director si es de este estilo; si no, el automático. */
  readonly guion: Guion | null;
  readonly delDirector: boolean;
  /** Motivos por los que el guion no cumple el contrato (vacío = se puede mostrar). */
  readonly problemas: readonly string[];
  readonly director: EstadoDirector;
  readonly pedirAlDirector: () => void;
  readonly volverAlAutomatico: () => void;
  /** RM1-e: render del guion que se ve, en el servidor. */
  readonly mp4: EstadoRender;
  readonly descargarMp4: () => void;
  /** S4: la pista que suena (null = «Sin música»), la sugerida del estilo y cómo cambiarla. */
  readonly pista: Pista | null;
  readonly sugerida: string;
  readonly elegirMusica: (id: string | null) => void;
  /** VL2a: mientras el Director trabaja, las escenas que ya llegaron (con las fotos del carrusel); si no, null. */
  readonly armando: Guion | null;
}

export function problemasDe(guion: Guion): string[] {
  const forma = validarGuion(guion);
  return forma.ok ? reglasGuion(guion) : forma.errores.map((e) => `${e.ruta}: ${e.mensaje}`);
}

export function useEstudioVideo(estado: Estado, runId: string | null): EstudioVideo {
  const [estilo, elegirEstilo] = useState<Estilo>(CATALOGO_ESTILOS[0]!.id);
  const [director, despachar] = useReducer(reducirDirector, DIRECTOR_INICIAL);
  const automaticos = useMemo(
    () => Object.fromEntries(CATALOGO_ESTILOS.map((f) => [f.id, guionDesdeEstado(estado, f.id)])),
    [estado],
  );
  // El guion del Director llega sin fotos (hasta F2): se le ponen las de los slides de donde salen sus textos.
  const delDirector = useMemo(
    () => (director.guion?.estilo === estilo ? conFotosDelLienzo(director.guion, estado) : null),
    [director.guion, estilo, estado],
  );
  // S4: la música va encima del guion (automático o del Director) y viaja igual al reproductor y al MP4.
  const [eleccionMusica, elegirMusica] = useState<EleccionMusica>(undefined);
  const pista = pistaElegida(eleccionMusica, estilo);
  const base = delDirector ?? automaticos[estilo] ?? null;
  const guion = useMemo(() => (base ? conMusica(base, pista) : null), [base, pista]);
  // VL2a: el guion a medio armar toma marca y atribución del automático; sin música (suena al terminar).
  const molde = automaticos[estilo];
  const armando = useMemo(
    () =>
      director.fase === "trabajando" && molde
        ? conFotosDelLienzo({ ...conMusica(molde, null), estilo, escenas: [...director.escenas] }, estado)
        : null,
    [director.fase, director.escenas, molde, estilo, estado],
  );
  const problemas = useMemo(() => (guion ? problemasDe(guion) : []), [guion]);
  const { estado: mp4, descargar: descargarMp4 } = useDescargaMp4(runId, problemas.length ? null : guion);
  return {
    estilo,
    elegirEstilo,
    automaticos,
    guion,
    delDirector: delDirector !== null,
    problemas,
    director,
    pedirAlDirector: () => {
      if (!runId || director.fase === "trabajando") return;
      void pedirGuionDirector(runId, estilo, conRitmo(despachar));
    },
    volverAlAutomatico: () => despachar({ tipo: "reiniciar" }),
    mp4,
    descargarMp4,
    pista,
    sugerida: SUGERIDA[estilo],
    elegirMusica,
    armando,
  };
}
