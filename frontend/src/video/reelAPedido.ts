/**
 * reelAPedido.ts — RV3i · El Reel que se pide DESPUÉS, desde un póster o un carrusel ya aprobado (lógica pura).
 *
 * La persona elige estilo, música y letras (nada viene decidido) y su elección se guarda sobre el estado del run,
 * como si la hubiera pedido en el formulario: el estudio, la mesa y el MP4 la leen del mismo lugar de siempre.
 */
import type { Estilo, Guion, Imagen } from "@video/guion";
import { pedir, type PedidoVideo, type Respuesta } from "../generar/api.ts";
import type { FotosPorSlide, HuecoImagen } from "../generar/tiraFotos.ts";
import type { AjustesRun, LetraReelGuardada } from "../lienzo/ajustesRun.ts";
import type { Estado } from "../timeline/types.ts";
import { fotoDeSlide, guionDesdeEstado } from "./guionDesdeEstado.ts";

/** De dónde salen las fotos del Reel: las de la pieza (lo normal), del PDF de la fuente, tuyas o ninguna. */
export type OrigenReel = "pieza" | "pdf" | "mias" | "ninguna";
/** {escena (desde 1): foto} ya recortada por el servidor. */
export type FotosReel = Readonly<Record<number, Imagen>>;

/** Lo que se elige sobre las fotos (se recuerda al volver con «Elegir otro estilo»). */
export interface EleccionFotos {
  origen: OrigenReel;
  porSlide: FotosPorSlide; // {escena: archivo} de «Mis fotos»
  sobrePdf: FotosPorSlide; // con «Del PDF», las tuyas que reemplazan alguna (aparte: las de «Mis fotos» no le ganan)
  licencia: string; // la de las fotos del PDF
}

/** Lo que se elige acá: lo del formulario y, además, las fotos. `fotos` ausente = las de la pieza; {} = ninguna. */
export type PedidoReel = PedidoVideo & { eleccion?: EleccionFotos; fotos?: FotosReel };

/** Cómo se llama la pieza de la que sale el Reel («Reel» = la persona pidió solo el Reel, RV8). */
export type NombrePieza = "póster" | "carrusel" | "Reel";

/** Elegir → armar a la vista → estrenado. */
export type EtapaReel = "elegir" | "armar" | "estrenado";

/** La letra elegida para el Reel (sin `efecto`, la de la pieza). */
export type LetraReel = Pick<PedidoVideo, "efecto" | "efectoEn">;

/** La letra guardada con la pieza, como la usa la pantalla, y al revés (null = no se eligió ninguna). */
export const letraGuardada = (ajustes: AjustesRun | null): LetraReel | null =>
  ajustes?.reel
    ? { ...(ajustes.reel.efecto ? { efecto: ajustes.reel.efecto } : {}), ...(ajustes.reel.efecto_en ? { efectoEn: [...ajustes.reel.efecto_en] } : {}) }
    : null;
export const paraGuardar = ({ efecto, efectoEn }: LetraReel): LetraReelGuardada => ({
  ...(efecto ? { efecto } : {}),
  ...(efectoEn?.length ? { efecto_en: efectoEn } : {}),
});

/** El estado con esa letra en el Reel, como si se hubiera pedido en el formulario. */
export function conLetraReel(estado: Estado, letra: LetraReel | null): Estado {
  if (!letra || !estado.run) return estado;
  const { reel_efecto: _e, reel_efecto_en: _l, ...run } = estado.run;
  return {
    ...estado,
    run: {
      ...run,
      ...(letra.efecto ? { reel_efecto: letra.efecto } : {}),
      ...(letra.efectoEn ? { reel_efecto_en: letra.efectoEn } : {}),
    },
  };
}

export function conPedido(estado: Estado, pedido: PedidoReel | null): Estado {
  const conLetra = conLetraReel(estado, pedido);
  return pedido && conLetra.run ? { ...conLetra, run: { ...conLetra.run, reel_estilo: pedido.estilo } } : estado;
}

/**
 * RV3j · Los estilos de Reel que combinan con cada familia de diseño (mismo lenguaje visual), del más parecido al menos.
 * La familia es la palabra que lleva el id de la plantilla (`poster_evento_manga_4x5`, `ig_carrusel_pasos_manga_…`).
 */
const COMBINAN: Readonly<Record<string, readonly Estilo[]>> = {
  bento: ["cristal", "tipografia_cinetica"],
  capsula: ["subtitulos", "poster_plano"],
  collage: ["zine", "garabato"],
  editorial: ["zine", "poster_plano"],
  geometric: ["poster_plano", "tipografia_cinetica"], // geometrica (carrusel) y geometrico (póster)
  kira: ["garabato", "shonen"],
  manga: ["shonen"],
  minimal: ["efectos_texto", "poster_plano"],
  neobrutal: ["acido", "poster_plano"],
  retro: ["poster_plano", "zine"],
  vanguardia: ["acido", "tipografia_cinetica"],
  y2k: ["cromo", "cristal"],
};
const SIN_FAMILIA: readonly Estilo[] = ["tipografia_cinetica", "efectos_texto"]; // los diseños base: tinta y aurora

export function estilosQueCombinan(plantillaId: string | undefined): readonly Estilo[] {
  if (!plantillaId) return [];
  const familia = Object.keys(COMBINAN).find((f) => plantillaId.includes(`_${f}`));
  return familia ? COMBINAN[familia]! : SIN_FAMILIA;
}

/** Las fotos que la pieza ya tiene, sin repetir (para mostrarlas en la tarjeta). */
export function fotosDeLaPieza(estado: Estado): { ref: string; src: string }[] {
  const fotos = Object.keys(estado.lienzo.imagenes).map(Number).sort((a, b) => a - b).flatMap((n) => fotoDeSlide(estado, n) ?? []);
  return fotos.filter((f, i) => fotos.findIndex((o) => o.ref === f.ref) === i);
}

/** El guion con las fotos elegidas en su escena (sin `fotos`, queda como está: con las de la pieza). El cierre nunca lleva. */
export function conFotos(guion: Guion, fotos: FotosReel | undefined): Guion {
  if (!fotos) return guion;
  return {
    ...guion,
    escenas: guion.escenas.map((e, i) => {
      if (e.tipo === "cierre") return e;
      const { imagen: _, ...resto } = e;
      const foto = fotos[i + 1];
      return foto ? { ...resto, imagen: foto } : resto;
    }),
  };
}

/** Las fotos de la elección, para verlas en los diseños antes de armar (sin definir = las de la pieza). Las del PDF recién
 * se saben al prepararlas: si no cambió nada, son las del Reel anterior. */
export function fotosALaVista(e: EleccionFotos, anterior: PedidoReel | null, ruta: (archivo: string) => string): FotosReel | undefined {
  if (e.origen === "pieza") return undefined;
  if (e.origen === "ninguna") return {};
  if (anterior?.fotos && mismaEleccion(anterior.eleccion, e) && fotosAlDia(anterior.fotos, e)) return anterior.fotos;
  return Object.fromEntries(Object.entries(tiraDe(e)).map(([n, archivo]) => [n, { src: ruta(archivo), alt: "" }]));
}

/** Los lugares de foto del Reel de esta pieza: una por escena, menos el cierre. */
export function huecosDelReel(estado: Estado): HuecoImagen[] {
  const escenas = guionDesdeEstado(estado, "tipografia_cinetica")?.escenas.length ?? 0;
  return Array.from({ length: Math.max(0, escenas - 1) }, (_, i) => ({ slide: i + 1, rol: "escena" }));
}

export const tiraDe = (e: EleccionFotos): FotosPorSlide => (e.origen === "pdf" ? e.sobrePdf : e.porSlide);

/** Qué fotos lleva, en una línea (`n`: las que tiene la pieza). */
export function resumenFotos(e: EleccionFotos, nombre: NombrePieza, n: number): string {
  if (e.origen === "pieza") return n > 1 ? `Las del ${nombre} (${n})` : `La del ${nombre}`;
  if (e.origen === "ninguna") return "Sin fotos";
  if (e.origen === "pdf") return "Del PDF, las elegimos por ti";
  const mias = Object.keys(e.porSlide).length;
  return mias === 0 ? "Elige las tuyas" : mias === 1 ? "1 tuya" : `${mias} tuyas`;
}

/** Lo que falta decidir sobre las fotos (null = nada). */
export function faltaDeFotos(e: EleccionFotos): string | null {
  if (e.origen === "mias" && Object.keys(e.porSlide).length === 0) return "Elige al menos una foto";
  if (e.origen === "pdf" && e.licencia.trim().length < 2) return "Escribe la licencia de las fotos";
  return null;
}

export const mismaEleccion = (a: EleccionFotos | undefined, b: EleccionFotos): boolean =>
  a !== undefined && a.origen === b.origen && (a.origen !== "pdf" || a.licencia === b.licencia) &&
  JSON.stringify(tiraDe(a)) === JSON.stringify(tiraDe(b));

/** ¿Las fotos tuyas ya están enteras? Las de Reels armados antes venían recortadas: se preparan otra vez. */
export const fotosAlDia = (fotos: FotosReel, e: EleccionFotos): boolean =>
  Object.keys(tiraDe(e)).every((n) => fotos[Number(n)]?.src.includes("/reel-entera-"));

export interface OpcionesFotos {
  pdf: boolean; // la fuente es un PDF y sigue guardado
  licencia: string;
}
const ruta = (runId: string) => `/api/runs/${encodeURIComponent(runId)}/video/fotos`;

export const pedirOpcionesFotos = (runId: string, llamar: typeof fetch = fetch) => pedir<OpcionesFotos>(ruta(runId), undefined, llamar);

/** El servidor recorta las fotos elegidas a cada escena y las deja listas para el Reel y su MP4. */
export async function prepararFotos(runId: string, e: EleccionFotos, escenas: number, llamar: typeof fetch = fetch): Promise<Respuesta<FotosReel>> {
  const cuerpo = {
    origen: e.origen,
    escenas,
    propias: Object.entries(tiraDe(e)).map(([n, archivo]) => ({ escena: Number(n), archivo })),
    ...(e.origen === "pdf" ? { licencia: e.licencia.trim() } : {}),
  };
  const r = await pedir<{ fotos: FotosReel }>(
    ruta(runId), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo) }, llamar,
  );
  return r.ok ? { ok: true, datos: r.datos.fotos } : r;
}
