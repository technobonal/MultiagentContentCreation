/**
 * reelAPedido.ts — RV3i · El Reel que se pide DESPUÉS, desde un póster o un carrusel ya aprobado (lógica pura).
 *
 * La persona elige estilo, música y letras (nada viene decidido) y su elección se guarda sobre el estado del run,
 * como si la hubiera pedido en el formulario: el estudio, la mesa y el MP4 la leen del mismo lugar de siempre.
 */
import type { PedidoVideo } from "../generar/api.ts";
import type { Estado } from "../timeline/types.ts";

/** Elegir → armar a la vista → estrenado; «estudio» es editarlo con el Director. */
export type EtapaReel = "elegir" | "armar" | "estrenado" | "estudio";

export function conPedido(estado: Estado, pedido: PedidoVideo | null): Estado {
  if (!pedido || !estado.run) return estado;
  const { reel_efecto: _e, reel_efecto_en: _l, ...run } = estado.run;
  return {
    ...estado,
    run: {
      ...run,
      reel_estilo: pedido.estilo,
      ...(pedido.efecto ? { reel_efecto: pedido.efecto } : {}),
      ...(pedido.efectoEn ? { reel_efecto_en: pedido.efectoEn } : {}),
    },
  };
}
