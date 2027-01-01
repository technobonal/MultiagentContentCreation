/**
 * useEstudioVideo.ts — LZ1 · Estado del video en el escenario único (sin Remotion: liviano).
 *
 * Lo comparten el escenario central (reproductor, tira de estilos, acciones) y la columna «Equipo» (el Director
 * con sus chips), por eso vive arriba de los dos. El estado sobrevive al cambiar entre Carrusel y Video.
 */
import { useEffect, useMemo, useReducer, useState } from "react";
import type { Estilo, Guion } from "@video/guion";
import { CATALOGO_ESTILOS } from "@video/estilos/catalogo";
import type { Estado } from "../timeline/types.ts";
import { validarGuion } from "../lib/validar.ts";
import { conLetra, guionDesdeEstado } from "./guionDesdeEstado.ts";
import { conFotos, type FotosReel } from "./reelAPedido.ts";
import { reglasGuion } from "./reglasGuion.ts";
import { useDescargaMp4, type EstadoRender } from "./mp4.ts";
import { conPista, conRitmo, DIRECTOR_INICIAL, pedirGuionDirector, reducirDirector, type EstadoDirector } from "./director.ts";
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
  /** RV4: fija el diseño y la música, y el Director lo arma a la vista (sin `pista`, la elige él). */
  readonly armarCon: (estilo: Estilo, pista: string | null) => void;
  readonly volverAlAutomatico: () => void;
  /** RV5: muestra un Reel ya armado (el guardado con la pieza), sin pedirle nada al Director. */
  readonly recuperar: (guion: Guion) => void;
  /** RM1-e: render del guion que se ve, en el servidor. */
  readonly mp4: EstadoRender;
  readonly descargarMp4: () => void;
  /** S4: la pista que suena (null = «Sin música»), la sugerida del estilo y cómo cambiarla. */
  readonly pista: Pista | null;
  readonly sugerida: string;
  readonly elegirMusica: (id: EleccionMusica) => void; // undefined = la sugerida del estilo
  /** VL2a: mientras el Director trabaja, las escenas que ya llegaron (con las fotos que él eligió, F2); si no, null. */
  readonly armando: Guion | null;
}

export function problemasDe(guion: Guion): string[] {
  const forma = validarGuion(guion);
  return forma.ok ? reglasGuion(guion) : forma.errores.map((e) => `${e.ruta}: ${e.mensaje}`);
}

/**
 * Estilo con el que abre el estudio: el que la persona pidió en el formulario (`reel_estilo`) y, si no pidió ninguno,
 * el primero del catálogo (2026-12-25, pedido de Frank: elegía Shōnen y el Director abría en Tipografía cinética).
 */
export function estiloInicial(estado: Estado): Estilo {
  return estado.run?.reel_estilo ?? CATALOGO_ESTILOS[0]!.id;
}

/** `fotos` (RV3k): las elegidas para el Reel a pedido ({} = ninguna); valen también para el guion del Director. */
export function useEstudioVideo(estado: Estado, runId: string | null, fotos?: FotosReel): EstudioVideo {
  // Lo que la persona toca en la tira manda; mientras no toque nada, va el estilo pedido (llega con el run).
  const [elegido, elegirEstilo] = useState<Estilo | null>(null);
  useEffect(() => elegirEstilo(null), [runId]);
  const estilo = elegido ?? estiloInicial(estado);
  const [director, despachar] = useReducer(reducirDirector, DIRECTOR_INICIAL);
  const automaticos = useMemo(
    () =>
      Object.fromEntries(
        CATALOGO_ESTILOS.map((f) => {
          const g = guionDesdeEstado(estado, f.id);
          return [f.id, g && conFotos(g, fotos)];
        }),
      ),
    [estado, fotos],
  );
  // F2: el Director elige las fotos (el backend ya pone la ruta real del run): se respeta su elección tal cual.
  const delDirector = useMemo(() => {
    const g = director.guion?.estilo === estilo ? director.guion : null;
    return g && conFotos(g, fotos);
  }, [director.guion, estilo, fotos]);
  // S4: la música va encima del guion (automático o del Director) y viaja igual al reproductor y al MP4.
  const [eleccionMusica, elegirMusica] = useState<EleccionMusica>(undefined);
  // DM1: cuando llega el guion del Director con su música, esa pasa a ser la elegida (la persona puede cambiarla).
  const musicaDirector = director.guion?.musica?.pista;
  useEffect(() => {
    if (musicaDirector) elegirMusica(musicaDirector);
  }, [director.guion, musicaDirector]);
  const pista = pistaElegida(eleccionMusica, estilo);
  const base = delDirector ?? automaticos[estilo] ?? null;
  // R2: el guion que se ve y se descarga lleva la letra de la pieza (las miniaturas no: diez a la vez pesan).
  const guion = useMemo(() => (base ? conLetra(conMusica(base, pista), estado) : null), [base, pista, estado]);
  // VL2a: el guion a medio armar toma marca y atribución del automático; sin música (suena al terminar).
  const molde = automaticos[estilo];
  const armando = useMemo(
    () =>
      director.fase === "trabajando" && molde
        ? { ...conLetra(conMusica(molde, null), estado), estilo, escenas: conFotos({ ...molde, escenas: [...director.escenas] }, fotos).escenas }
        : null,
    [director.fase, director.escenas, molde, estilo, estado, fotos],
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
    armarCon: (nuevo, pistaPedida) => {
      elegirEstilo(nuevo);
      elegirMusica(pistaPedida ?? undefined);
      if (!runId || director.fase === "trabajando") return;
      despachar({ tipo: "inicio", roles: [] }); // la mesa aparece ya, sin esperar la primera señal del servidor
      void pedirGuionDirector(runId, nuevo, conPista(conRitmo(despachar), pistaPedida));
    },
    volverAlAutomatico: () => despachar({ tipo: "reiniciar" }),
    recuperar: (g) => {
      elegirEstilo(g.estilo);
      elegirMusica(g.musica?.pista ?? null); // sin música guardada = la persona la sacó
      despachar({ tipo: "guion", guion: g, modelo: "" });
    },
    mp4,
    descargarMp4,
    pista,
    sugerida: SUGERIDA[estilo],
    elegirMusica,
    armando,
  };
}
