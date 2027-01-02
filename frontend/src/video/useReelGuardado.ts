/**
 * useReelGuardado.ts — RV5 · El Reel armado se guarda solo con la pieza y vuelve al abrirla (pedido de Frank, 2027-01-01).
 *
 * Antes vivía en la pestaña: al recargar había que armarlo de nuevo, y eso gastaba otro guion del Director. Se guarda lo
 * que se ve (estilo, escenas, música y fotos) cada vez que cambia; la letra ya se guarda aparte (`ajustes.reel`).
 */
import { useEffect, useRef, useState } from "react";
import type { Guion } from "@video/guion";
import { guardarAjuste, type AjustesRun, type ReelArmado } from "../lienzo/ajustesRun.ts";
import type { Estado } from "../timeline/types.ts";
import { letraGuardada, type PedidoReel } from "./reelAPedido.ts";
import { reelAprobado } from "./reelEnVivo.ts";
import { conTextosNuevos, type TextosPieza } from "./textosDelReel.ts";
import { problemasDe, type EstudioVideo } from "./useEstudioVideo.ts";

export const paraGuardarReel = (guion: Guion, pedido: PedidoReel): ReelArmado => ({
  guion,
  pista: pedido.pista,
  ...(pedido.eleccion ? { eleccion: pedido.eleccion } : {}),
  ...(pedido.fotos ? { fotos: pedido.fotos } : {}),
});

/** El Reel guardado, listo para mostrar; null si no hay o si esta versión ya no lo puede mostrar. */
export function reelGuardado(ajustes: AjustesRun | null): { guion: Guion; pedido: PedidoReel } | null {
  const r = ajustes?.reel_armado;
  if (!r || problemasDe(r.guion).length > 0) return null;
  const { guion, pista, eleccion, fotos } = r;
  return { guion, pedido: { estilo: guion.estilo, pista, ...letraGuardada(ajustes), ...(eleccion ? { eleccion } : {}), ...(fotos ? { fotos } : {}) } };
}

/** RV8 · «Reel» solo sin uno guardado (piezas de antes, o el servidor se reinició): el que se aprobó. null si no se puede mostrar. */
export function reelDeFabrica(estado: Estado, ajustes: AjustesRun | null): { guion: Guion; pedido: PedidoReel } | null {
  const guion = reelAprobado(estado);
  if (guion.escenas.length === 0 || problemasDe(guion).length > 0) return null;
  const { reel_efecto: efecto, reel_efecto_en: efectoEn, reel_pista: pista } = estado.run ?? {};
  const letra = letraGuardada(ajustes) ?? { ...(efecto ? { efecto } : {}), ...(efectoEn ? { efectoEn: [...efectoEn] } : {}) };
  return { guion, pedido: { estilo: guion.estilo, pista: pista ?? null, ...letra } };
}

/** Lo que distingue a un Reel de otro: si no cambia, no se vuelve a guardar (abrir la pieza no escribe nada). */
export const claveReel = ({ guion, pista, eleccion, fotos }: ReelArmado): string =>
  JSON.stringify([guion.estilo, guion.escenas, guion.musica?.pista ?? null, pista, eleccion ?? null, fotos ?? null]);

const ESPERA_MS = 300; // elegir la música o el estilo de a varios toques guarda una sola vez
// Sin conexión (un reinicio del servidor, internet que se corta) se reintenta hasta guardarlo: antes se probaba una sola
// vez y el Reel se perdía al recargar (run_12b15598, 2027-01-01).
const REINTENTO_MS = 3000;
const REINTENTO_MAX_MS = 15000;
export const AVISO_REINTENTO = "Se cortó la conexión. Tu Reel se guarda solo apenas vuelva: no cierres ni recargues esta página.";

/** Devuelve qué decirle a la persona si todavía no se pudo guardar, o null. `sinTocar`: la persona todavía no empezó otro Reel en esta pestaña. */
export function useReelGuardado({ runId, ajustes, textosPieza, video, pedido, sinTocar, deFabrica = null, alRecuperar }: {
  runId: string;
  ajustes: AjustesRun | null; // null mientras se leen
  textosPieza: TextosPieza; // los de la pieza, con las correcciones puestas
  video: EstudioVideo;
  pedido: PedidoReel | null; // null = no hay un Reel armado
  sinTocar: boolean;
  deFabrica?: { guion: Guion; pedido: PedidoReel } | null; // el que se muestra si no hay uno guardado (RV8)
  alRecuperar: (pedido: PedidoReel) => void;
}): string | null {
  const [error, setError] = useState<string | null>(null);
  const clave = useRef<string | null>(null);
  const textos = ajustes && JSON.stringify(ajustes.textos ?? []);
  const textosAntes = useRef<string | null>(null);
  const piezaAntes = useRef<TextosPieza>({});

  useEffect(() => {
    if (textos === null) return;
    const primera = textosAntes.current === null;
    const cambio = !primera && textosAntes.current !== textos;
    textosAntes.current = textos;
    const antes = piezaAntes.current;
    piezaAntes.current = textosPieza;
    if (primera && sinTocar) {
      const guardado = reelGuardado(ajustes) ?? deFabrica;
      if (!guardado) return;
      clave.current = claveReel(paraGuardarReel(guardado.guion, guardado.pedido)); // mostrarlo no guarda nada
      video.recuperar(guardado.guion);
      alRecuperar(guardado.pedido);
    } else if (cambio) {
      // Se corrigió un texto: el guion del Director sigue, con la frase nueva en su escena (RV6). Si así no entra, queda
      // el automático de la pieza. El servidor olvidó el guardado al corregir: se vuelve a guardar.
      clave.current = null;
      const nuevo = video.delDirector && video.guion ? conTextosNuevos(video.guion, antes, textosPieza) : null;
      if (nuevo && problemasDe(nuevo).length === 0) video.recuperar(nuevo);
      else video.volverAlAutomatico();
    }
    // Solo cuando llegan los ajustes o cambian los textos.
  }, [textos]);

  const listo = pedido && video.guion && video.director.fase !== "trabajando" && video.problemas.length === 0;
  const armado = listo ? paraGuardarReel(video.guion!, pedido) : null;
  const nueva = armado && claveReel(armado);
  useEffect(() => {
    if (!armado || nueva === clave.current) return;
    let vigente = true; // false si el Reel volvió a cambiar: lo guarda el efecto siguiente
    let t = setTimeout(() => {
      clave.current = nueva;
      void guardar(REINTENTO_MS);
    }, ESPERA_MS);
    const guardar = async (espera: number): Promise<void> => {
      const r = await guardarAjuste(runId, { reel_armado: armado });
      if (!vigente) return;
      if (r.ok) return setError(null);
      if (!r.pasajero) return setError(`No pudimos guardar tu Reel: ${r.error} Descarga el MP4 para no perderlo.`);
      setError(AVISO_REINTENTO);
      t = setTimeout(() => void guardar(Math.min(espera * 2, REINTENTO_MAX_MS)), espera);
    };
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [runId, nueva]);
  return error;
}
