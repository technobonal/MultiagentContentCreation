/**
 * poses.ts — Las 7 poses de Kira, embebidas como data URI (`?inline`): el slide no depende de que cargue otra imagen,
 * así la exportación a PNG y el video la muestran siempre. Origen: `_notas/slides_2026/kira_poses.py` (stickers con
 * contorno negro, halo negro difuso y un toque de magenta). `proporcion` = ancho / alto de cada archivo.
 */
import type { Pose } from "../mascota.ts";
import duda from "./kira_duda.webp?inline";
import lista from "./kira_lista.webp?inline";
import lupa from "./kira_lupa.webp?inline";
import piensa from "./kira_piensa.webp?inline";
import sello from "./kira_sello.webp?inline";
import senala from "./kira_senala.webp?inline";
import sorpresa from "./kira_sorpresa.webp?inline";

export const POSES_KIRA: Readonly<Record<Pose, { href: string; proporcion: number }>> = {
  lupa: { href: lupa, proporcion: 1.027 },
  piensa: { href: piensa, proporcion: 0.892 },
  sorpresa: { href: sorpresa, proporcion: 0.911 },
  duda: { href: duda, proporcion: 0.92 },
  lista: { href: lista, proporcion: 0.86 },
  senala: { href: senala, proporcion: 0.911 },
  sello: { href: sello, proporcion: 0.855 },
};
