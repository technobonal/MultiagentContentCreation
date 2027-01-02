/**
 * «Nuevo carrusel» (P3): hablar con el backend para elegir o subir la fuente, listar las plantillas y lanzar
 * un run. Ninguna función tira: devuelven `{ ok: false, error }` con el motivo del servidor para mostrarlo.
 *
 * `armarEntrada` es puro: arma el cuerpo de POST /api/runs según contracts/input/input.schema.json
 * (el servidor lo vuelve a validar igual; esto solo evita mandar algo que ya sabemos que es inválido).
 */

import type { LugarEfecto } from "@video/guion";
import type { EfectoTexto, Molde, TamanoLetra } from "../timeline/types.ts";
import { rotuloPieza, type Publicacion } from "./publicacion.ts";
import { imagenesDe } from "./tiraFotos.ts";
import type { FotosPorSlide, HuecoImagen } from "./tiraFotos.ts";

export interface Fuente {
  nombre: string;
  tipo: string; // md | txt | pdf
  bytes: number;
  modificada: number;
  vence?: string | null; // SD2: cuándo se borra sola (null = no vence)
}

/** SD1f-3 · Foto propia (JPG/PNG): el ancho y el alto sirven para avisar si alcanza para imprimir (póster). */
export interface Foto {
  nombre: string;
  bytes: number;
  ancho: number;
  alto: number;
  vence?: string | null;
}

export interface Plantilla {
  id: string;
  descripcion: string;
  fondos: string[];
  num_slides: number;
  formato?: string; // PO1: "carrusel_1080x1350" | "poster_4x5" | "poster_a"
  tipo_mensaje?: string; // PO1-c3: en un póster, su objetivo («evento», «promocion», «mensaje_central»)
  etiquetas?: string[]; // PO1-d2: en un póster, una de ellas es su estilo («retro», «urbano»…)
  // Submenú de la plantilla: paletas de color (con sus colores para la muestra) y formas. Vacío = sin submenú.
  variantes?: { id: string; nombre: string; colores: string[]; reemplazos?: Record<string, string> }[];
  composiciones?: { id: string; nombre: string }[];
  moldes?: { id: Molde; nombre: string }[]; // slides especiales que la plantilla sabe dibujar
  efectos?: { id: EfectoTexto; nombre: string }[]; // efectos de texto de sus letras grandes
  ideal_para?: Publicacion[]; // tipos de publicación para los que se recomienda
  huecos?: HuecoImagen[]; // SD1f-6: los huecos de imagen de la plantilla (para la tira de fotos)
}

/** PO1 · ¿Es de carrusel? (las fichas sin `formato`, de antes de los pósters, también lo son). */
export const esCarrusel = (p: Plantilla) => !p.formato || p.formato === "carrusel_1080x1350";

/** PO1-c3 · ¿Es de póster? */
export const esPosterPlantilla = (p: Plantilla) => (p.formato ?? "").startsWith("poster");

/** PO1-d2 · Estilos de póster conocidos (la etiqueta de la ficha → el nombre que ve la persona). */
const ESTILOS_POSTER: Record<string, string> = {
  retro: "Retro", geometrico: "Geométrico", kira: "Aventura Kira", minimal: "Minimal", vanguardia: "Vanguardia", editorial: "Editorial", urbano: "Urbano", cine: "Cine",
};

/** Estilos propios del póster que no son un diseño del carrusel: no se ofrecen (pedido de Frank, 2026-12-24), pero
 * siguen en el catálogo y el backend los acepta. */
const POSTER_PROPIOS = ["retro", "minimal", "vanguardia", "editorial", "urbano", "cine"];
const A_CARRUSEL: Record<string, string> = { geometrico: "geometrica" };

/** El diseño del carrusel al que corresponde un póster («oscuro», «kira»…), o null si es un estilo propio. El
 * póster sin etiqueta de estilo es el par de Oscuro. */
export function disenoDeCarrusel(p: Plantilla): string | null {
  const etiquetas = p.etiquetas ?? [];
  if (etiquetas.some((e) => POSTER_PROPIOS.includes(e))) return null;
  return etiquetas.map((e) => A_CARRUSEL[e] ?? e).find((e) => e in NOMBRES) ?? "oscuro";
}

/** El orden de los diseños del carrusel (el del mosaico de los dos). */
export const ordenDiseno = (p: Plantilla) => Object.keys(NOMBRES).indexOf(disenoDeCarrusel(p) ?? "");

/** PO1-d2 · Nombre del estilo de un póster: el del diseño del carrusel que le corresponde o, si es propio, el suyo. */
export const estiloPoster = (p: Plantilla) => {
  const clave = disenoDeCarrusel(p);
  return clave ? NOMBRES[clave] : ESTILOS_POSTER[(p.etiquetas ?? []).find((e) => e in ESTILOS_POSTER) ?? ""] ?? "Clásico";
};

/** PO1-c3 · Qué se crea: un carrusel de 6 slides o un póster de una página. */
export type Pieza = "carrusel" | "poster";

/** PO1-c5 · Estilos de video que se pueden pedir junto con la pieza (los del catálogo de video). */
export type EstiloVideo = "tipografia_cinetica" | "poster_plano" | "efectos_texto" | "shonen" | "acido" | "subtitulos" | "cristal" | "zine" | "cromo" | "garabato";

/** PO1-c5 · El Reel pedido en el formulario: estilo y pista (null = la elige el Director). */
export interface PedidoVideo {
  estilo: EstiloVideo;
  pista: string | null;
  efecto?: EfectoTexto | "ninguno"; // R2: letras del título del Reel; sin valor, las de la pieza
  efectoEn?: LugarEfecto[]; // R2: dónde va el efecto; sin valor, en todos
}

/**
 * PO1-c5 · Lo que la persona quiere ENTREGAR. El Reel siempre sale de una pieza verificada (sus textos son el guion
 * fiel), así que «Reel» solo corre el carrusel por dentro y deja el MP4 como entrega principal.
 */
export type Entrega = "carrusel" | "reel" | "carrusel_reel" | "poster" | "poster_reel";

export const ENTREGAS: readonly { id: Entrega; nombre: string; desc: string; icono: string }[] = [
  { id: "carrusel", nombre: "Carrusel", desc: "6 slides", icono: "▤" },
  { id: "reel", nombre: "Reel", desc: "Video 9:16", icono: "▶" },
  { id: "carrusel_reel", nombre: "Carrusel + Reel", desc: "6 slides y su video", icono: "▤▶" },
  { id: "poster", nombre: "Póster", desc: "1 página", icono: "▮" },
  { id: "poster_reel", nombre: "Póster + Reel", desc: "1 página y su video", icono: "▮▶" },
];

export const VIDEO_POR_DEFECTO: PedidoVideo = { estilo: "tipografia_cinetica", pista: null };

/** La entrega que describe el pedido (pieza + si lleva Reel y si el Reel es lo principal). */
export function entregaDe(p: Pedido): Entrega {
  const poster = p.pieza === "poster";
  if (!p.video) return poster ? "poster" : "carrusel";
  if (poster) return "poster_reel";
  return p.reelPrincipal ? "reel" : "carrusel_reel";
}

/** Los campos del pedido para una entrega (conserva el estilo y la música ya elegidos). */
export function camposDeEntrega(p: Pedido, e: Entrega): Pick<Pedido, "pieza" | "video" | "reelPrincipal"> {
  const conReel = e === "reel" || e === "carrusel_reel" || e === "poster_reel";
  return {
    pieza: e === "poster" || e === "poster_reel" ? "poster" : "carrusel",
    video: conReel ? (p.video ?? VIDEO_POR_DEFECTO) : undefined,
    reelPrincipal: e === "reel",
  };
}

/** Título del formulario: «Nuevo carrusel», «Nuevo Reel», «Nuevo póster + Reel»… (Reel es un nombre propio). */
export function tituloEntrega(e: Entrega): string {
  const nombre = ENTREGAS.find((x) => x.id === e)?.nombre ?? "Carrusel";
  return `Nuevo ${nombre.replace(/^(Carrusel|Póster)/, (m) => m.toLocaleLowerCase())}`;
}

/** Texto del botón ▶ según lo que se entrega. */
export function rotuloGenerar(e: Entrega): string {
  return {
    carrusel: "Generar carrusel",
    reel: "Generar Reel",
    carrusel_reel: "Generar carrusel + Reel",
    poster: "Generar póster",
    poster_reel: "Generar póster + Reel",
  }[e];
}

/** ¿La plantilla tiene algo para elegir en su submenú? */
export const tieneSubmenu = (p: Plantilla | undefined) =>
  (p?.variantes?.length ?? 0) > 1 || (p?.composiciones?.length ?? 0) > 1;

/** Rótulo del desplegable según lo que la plantilla ofrece de verdad («colores», «forma» o los dos). */
export function rotuloSubmenu(p: Plantilla): string {
  const colores = (p.variantes?.length ?? 0) > 1;
  const forma = (p.composiciones?.length ?? 0) > 1;
  return colores && forma ? "colores y forma" : colores ? "colores" : "forma";
}

export type Idioma = "es" | "pt-BR";

/** Permiso para usar las fotos de un PDF: se pregunta por fuente (cada una tiene sus derechos). */
export type PermisoFotos = "pendiente" | "si" | "no";

/** De dónde salen las fotos: del PDF (con permiso), las de la persona o ninguna. */
export type OrigenFotos = "pdf" | "mias" | "ninguna";

/** TL1 · «Destacar una cifra en gigante»: encendida mientras la persona no la apague. */
export const cifraGigante = (p: Pick<Pedido, "moldes">): boolean => p.moldes === undefined || p.moldes.includes("dato");

export interface Pedido {
  fuente: string;
  plantilla: string; // "auto" o el id de una plantilla
  variante: string; // "auto" (la original del diseño) o el id de una paleta de la plantilla
  composicion: string; // "auto" (se sortea) o el id de una forma de la plantilla
  publicacion?: Publicacion; // qué tipo de publicación quiere hacer (decide qué diseños se recomiendan)
  moldes?: Molde[]; // slides especiales que el agente PUEDE usar; el formulario solo ofrece la cifra gigante
  tamanoLetra?: TamanoLetra; // sin valor, mediana
  efecto?: "auto" | EfectoTexto | "ninguno"; // efecto de las letras grandes; sin valor o "auto", se sortea
  mascota?: boolean; // Kira en cada slide; sin valor, sí
  idioma: Idioma;
  atribucion: string;
  licencia: string;
  fotos: PermisoFotos;
  licenciaFotos: string; // con qué licencia se usan las fotos (va en cada foto y en el slide de fuentes)
  origenFotos?: OrigenFotos; // lo último que eligió; con un PDF sin decidir no cuenta (ver `origenDeFotos`)
  fotosPorSlide?: FotosPorSlide; // SD1f-6: {slide: archivo} de tus fotos; los huecos sin foto tuya los llena el PDF
  // Con «Del PDF», las tuyas que reemplazan alguna. Aparte de `fotosPorSlide` y atadas a su fuente: una foto recordada
  // de otro trabajo no le gana al PDF (run_b88556dc).
  fotosSobrePdf?: { fuente: string; porSlide: FotosPorSlide };
  // PO1-c3 · Póster: su plantilla (cada una es de un objetivo), su formato y el enlace que se vuelve QR.
  pieza?: Pieza;
  poster?: { plantilla: string; formato: string; objetivo: string };
  enlace?: string;
  // PO1-c5 · El Reel que se arma solo al aprobar (ausente = sin Reel automático).
  video?: PedidoVideo;
  reelPrincipal?: boolean;
}

/** PO1-c5 · El bloque `video` de la entrada (contrato): estilo, la pista si se eligió y si es la entrega principal. */
function videoDeEntrada(p: Pedido): Record<string, unknown> | undefined {
  if (!p.video) return undefined;
  return {
    estilo: p.video.estilo,
    ...(p.video.pista ? { musica: { pista: p.video.pista } } : {}),
    ...(p.video.efecto ? { efecto: p.video.efecto } : {}),
    ...(p.video.efectoEn?.length && p.video.efecto !== "ninguno" ? { efecto_en: p.video.efectoEn } : {}),
    ...(p.reelPrincipal && p.pieza !== "poster" ? { principal: true } : {}),
  };
}

/** El enlace del QR es opcional; si se escribe, tiene que ser https (el contrato no acepta otro). */
export const enlaceValido = (enlace: string | undefined) => !enlace?.trim() || /^https:\/\/\S+\.\S+/.test(enlace.trim());

/** SD1f-5 · Tope de fotos propias por carrusel (el contrato admite 5; las plantillas tienen 5 huecos). */
export const MAX_FOTOS_PROPIAS = 5;
/** Licencia de las fotos propias: la persona declara que son suyas (sale en el crédito de cada foto). */
export const LICENCIA_FOTOS_PROPIAS = "Fotos propias";

export const esPdf = (nombre: string) => nombre.toLowerCase().endsWith(".pdf");

/** Qué tarjeta de fotos está elegida. null = hay un PDF nuevo y falta decidir. */
export function origenDeFotos(p: Pedido): OrigenFotos | null {
  const elegido = p.origenFotos === "pdf" ? undefined : p.origenFotos;
  if (esPdf(p.fuente) && p.fotos === "si") return "pdf";
  if (esPdf(p.fuente) && p.fotos === "pendiente") return null;
  // Sin elegir nada: las fotos que ya puso o ninguna (UX2: cinco huecos vacíos parecían obligatorios).
  return elegido ?? (Object.keys(p.fotosPorSlide ?? {}).length > 0 ? "mias" : "ninguna");
}

/** Lo que cambia en el pedido al tocar una tarjeta (las fotos ya cargadas no se borran). */
export const elegirOrigen = (p: Pedido, origen: OrigenFotos): Partial<Pedido> => ({
  origenFotos: origen,
  ...(esPdf(p.fuente) ? { fotos: origen === "pdf" ? "si" : "no" } : {}),
});

/** Las fotos propias que valen para lo elegido: con «Sin fotos», ninguna; con «Del PDF», solo las que se pusieron ahí
 * (en el póster, que lleva una sola, manda el PDF). Las de «Mis fotos» quedan guardadas para cuando se vuelva. */
export function fotosVigentes(p: Pedido): FotosPorSlide {
  const origen = origenDeFotos(p);
  if (origen === "ninguna") return {};
  if (origen !== "pdf") return p.fotosPorSlide ?? {};
  return p.pieza !== "poster" && p.fotosSobrePdf?.fuente === p.fuente ? p.fotosSobrePdf.porSlide : {};
}

/** Guarda la tira en el lugar de lo elegido (ver `fotosVigentes`). */
export const conFotosVigentes = (p: Pedido, porSlide: FotosPorSlide): Partial<Pedido> =>
  origenDeFotos(p) === "pdf" ? { fotosSobrePdf: { fuente: p.fuente, porSlide } } : { fotosPorSlide: porSlide };

export type Respuesta<T> = { ok: true; datos: T } | { ok: false; error: string };

type Llamar = typeof fetch;

/** Motivos que manda el backend ({"motivos": [...]}) o un texto genérico con el código HTTP. */
async function motivo(r: Response): Promise<string> {
  try {
    const cuerpo = (await r.json()) as { motivos?: unknown };
    if (Array.isArray(cuerpo.motivos) && cuerpo.motivos.length > 0) return cuerpo.motivos.join(" · ");
  } catch {
    // sin cuerpo JSON: se usa el genérico
  }
  if (r.status === 429) return "Ya hay piezas creándose: espera a que termine una y vuelve a intentar.";
  return `El servidor respondió ${r.status}.`;
}

export async function pedir<T>(url: string, init: RequestInit | undefined, llamar: Llamar): Promise<Respuesta<T>> {
  let r: Response;
  try {
    r = await llamar(url, init);
  } catch {
    return { ok: false, error: "No hay conexión con Fidalia. Revisa tu internet y vuelve a intentar." };
  }
  if (!r.ok) return { ok: false, error: await motivo(r) };
  try {
    return { ok: true, datos: (await r.json()) as T };
  } catch {
    return { ok: false, error: "Algo salió mal al leer la respuesta. Vuelve a intentar." };
  }
}

export async function pedirFuentes(llamar: Llamar = fetch): Promise<Respuesta<Fuente[]>> {
  const r = await pedir<{ fuentes: Fuente[] }>("/api/fuentes", undefined, llamar);
  return r.ok ? { ok: true, datos: r.datos.fuentes } : r;
}

export async function pedirPlantillas(llamar: Llamar = fetch): Promise<Respuesta<Plantilla[]>> {
  const r = await pedir<{ plantillas: Plantilla[] }>("/api/plantillas", undefined, llamar);
  return r.ok ? { ok: true, datos: r.datos.plantillas } : r;
}

/** Sube el archivo tal cual (sin multipart); devuelve el nombre final con el que quedó guardado. */
export async function subirFuente(archivo: File, llamar: Llamar = fetch): Promise<Respuesta<string>> {
  const r = await pedir<{ nombre: string }>(
    `/api/fuentes?nombre=${encodeURIComponent(archivo.name)}`,
    { method: "POST", body: archivo, headers: { "Content-Type": "application/octet-stream" } },
    llamar,
  );
  return r.ok ? { ok: true, datos: r.datos.nombre } : r;
}

export async function pedirFotos(llamar: Llamar = fetch): Promise<Respuesta<Foto[]>> {
  const r = await pedir<{ fotos: Foto[] }>("/api/fotos", undefined, llamar);
  return r.ok ? { ok: true, datos: r.datos.fotos } : r;
}

/** SD1f-5 · Borra una foto propia (204 sin cuerpo). */
export async function borrarFoto(nombre: string, llamar: Llamar = fetch): Promise<Respuesta<null>> {
  try {
    const r = await llamar(`/api/fotos/${encodeURIComponent(nombre)}`, { method: "DELETE" });
    return r.ok ? { ok: true, datos: null } : { ok: false, error: await motivo(r) };
  } catch {
    return { ok: false, error: "No hay conexión con Fidalia. Revisa tu internet y vuelve a intentar." };
  }
}

/** Sube la foto tal cual (como las fuentes); devuelve su ficha con el nombre final y el tamaño en píxeles. */
export async function subirFoto(archivo: File, llamar: Llamar = fetch): Promise<Respuesta<Foto>> {
  return pedir<Foto>(
    `/api/fotos?nombre=${encodeURIComponent(archivo.name)}`,
    { method: "POST", body: archivo, headers: { "Content-Type": "application/octet-stream" } },
    llamar,
  );
}

/** Cuerpo de POST /api/runs. La plantilla «auto» no se manda: la elige el agente. */
export function armarEntrada(p: Pedido): Record<string, unknown> {
  const entrada = armarEntradaPieza(p);
  const video = videoDeEntrada(p);
  if (video) entrada.video = video;
  return entrada;
}

function armarEntradaPieza(pedido: Pedido): Record<string, unknown> {
  const p = { ...pedido, fotosPorSlide: fotosVigentes(pedido) };
  if (p.pieza === "poster" && p.poster) return entradaPoster(p, p.poster);
  const entrada: Record<string, unknown> = {
    fuente: {
      tipo: "documento",
      referencia: p.fuente,
      idioma_salida: p.idioma,
      atribucion: p.atribucion.trim(),
      licencia: p.licencia.trim(),
    },
    destino: {
      red: "instagram",
      formato: "carrusel_1080x1350",
      ...(p.publicacion ? { publicacion: p.publicacion } : {}), // R3: en el Reel orienta al Director
    },
  };
  permisoDelPdf(p, entrada);
  // c5-8e: el Reel solo no usa plantilla (lo que quedó guardado del carrusel no viaja). RV3f: sí las fotos del PDF.
  // c5-8f: sí lleva las fotos propias que la persona eligió para la portada y las escenas 2 y 3.
  if (esReelSolo(p)) {
    const fotosReel = Object.fromEntries(Object.entries(p.fotosPorSlide ?? {}).filter(([n]) => Number(n) <= 3));
    const propias = imagenesDe(fotosReel, LICENCIA_FOTOS_PROPIAS);
    if (propias.length > 0) entrada.recursos = { imagenes: propias };
    return entrada;
  }
  const imagenes = imagenesDe(p.fotosPorSlide ?? {}, LICENCIA_FOTOS_PROPIAS).slice(0, MAX_FOTOS_PROPIAS);
  // Cada una con su slide: el director de arte la pone en ese hueco y el PDF llena los que quedan libres.
  if (imagenes.length > 0) entrada.recursos = { imagenes };
  const diseno: Record<string, unknown> = {
    moldes: cifraGigante(p) ? ["dato"] : [], // sin el campo, el backend los permitiría todos
    ...(p.tamanoLetra && p.tamanoLetra !== "mediana" ? { tamano_letra: p.tamanoLetra } : {}),
    ...(p.efecto && p.efecto !== "auto" ? { efecto: p.efecto } : {}),
    ...(p.mascota === false ? { mascota: false } : {}),
  };
  if (p.plantilla !== "auto") {
    diseno.plantilla = { modo: "fijo", valor: p.plantilla };
    // Paleta y forma solo tienen sentido con una plantilla fija; «auto»: paleta original del diseño y forma sorteada.
    if (p.variante && p.variante !== "auto") diseno.variante = p.variante;
    if (p.composicion && p.composicion !== "auto") diseno.composicion = p.composicion;
  }
  if (Object.keys(diseno).length > 0) entrada.diseno = diseno;
  return entrada;
}

/**
 * PO1-c3 · Entrada del póster: su plantilla fija (la del objetivo elegido) y, si hay, el enlace del QR.
 * PF1: y la foto propia del hueco del diseño, si eligió una (la tira ya filtró los huecos de esta plantilla).
 */
/** Solo un PDF trae fotos, y solo con el permiso explícito de la persona. */
function permisoDelPdf(p: Pedido, entrada: Record<string, unknown>): void {
  if (esPdf(p.fuente) && p.fotos === "si") (entrada.fuente as Record<string, unknown>).licencia_fotos = p.licenciaFotos.trim();
}

function entradaPoster(p: Pedido, poster: NonNullable<Pedido["poster"]>): Record<string, unknown> {
  const entrada: Record<string, unknown> = {
    fuente: {
      tipo: "documento",
      referencia: p.fuente,
      idioma_salida: p.idioma,
      atribucion: p.atribucion.trim(),
      licencia: p.licencia.trim(),
    },
    destino: { formato: poster.formato, objetivo: poster.objetivo },
    diseno: {
      plantilla: { modo: "fijo", valor: poster.plantilla },
      ...(p.efecto && p.efecto !== "auto" ? { efecto: p.efecto } : {}),
    },
  };
  permisoDelPdf(p, entrada);
  const imagenes = imagenesDe(p.fotosPorSlide ?? {}, LICENCIA_FOTOS_PROPIAS).slice(0, MAX_FOTOS_PROPIAS);
  const recursos: Record<string, unknown> = {};
  if (p.enlace?.trim()) recursos.enlace = p.enlace.trim();
  if (imagenes.length > 0) recursos.imagenes = imagenes;
  if (Object.keys(recursos).length > 0) entrada.recursos = recursos;
  return entrada;
}

/** Lo que falta para poder lanzar (vacío = listo). Los mínimos son los del contrato de entrada. */
/** c5-8e · «Reel» solo: lo escribe el Director del Reel desde la fuente, sin plantilla ni fotos del carrusel. */
export function esReelSolo(p: Pedido): boolean {
  return p.pieza !== "poster" && p.video !== undefined && p.reelPrincipal === true;
}

/** Dónde va el crédito de la fuente, según lo que se entrega. */
export function dondeVaElCredito(p: Pedido): string {
  return esReelSolo(p) ? "el pie del Reel" : p.pieza === "poster" ? "el pie del póster" : "el último slide";
}

/** Un dato que falta para generar y el paso del formulario donde se completa (UX2: el aviso lleva hasta ahí). */
export interface Falta {
  readonly texto: string;
  /** Selector del paso en la pantalla «Crear». */
  readonly paso: ".paso-fuente" | ".de-esta-fuente" | ".paso-publicacion" | ".paso-enlace" | ".paso-fotos";
}

/** Lo que falta para poder generar, en el orden de la pantalla ([] = listo). */
export function faltas(p: Pedido, conFotos = true): Falta[] {
  const f: Falta[] = [];
  if (!p.fuente) f.push({ texto: "Sube o elige tu documento.", paso: ".paso-fuente" });
  if (p.atribucion.trim().length < 2)
    f.push({ texto: `Escribe quién es el autor del documento (va en ${dondeVaElCredito(p)}).`, paso: ".de-esta-fuente" });
  if (p.licencia.trim().length < 2) f.push({ texto: "Escribe la licencia del documento.", paso: ".de-esta-fuente" });
  if (p.pieza === "poster") {
    if (!p.poster) f.push({ texto: "Elige qué quieres publicar.", paso: ".paso-publicacion" });
    if (!enlaceValido(p.enlace)) f.push({ texto: "El enlace tiene que empezar con https:// (o déjalo vacío).", paso: ".paso-enlace" });
  }
  if (!conFotos) return f;
  if (esPdf(p.fuente) && p.fotos === "pendiente")
    f.push({ texto: "Elige de dónde salen las fotos: del PDF, tuyas o sin fotos.", paso: ".paso-fotos" });
  if (esPdf(p.fuente) && p.fotos === "si" && p.licenciaFotos.trim().length < 2)
    f.push({ texto: "Escribe la licencia de las fotos (por ejemplo «Fotos propias del autor»).", paso: ".paso-fotos" });
  return f;
}

export const faltantes = (p: Pedido, conFotos = true): string[] => faltas(p, conFotos).map((f) => f.texto);

export async function iniciarRun(p: Pedido, llamar: Llamar = fetch): Promise<Respuesta<string>> {
  const r = await pedir<{ run_id: string }>(
    "/api/runs",
    { method: "POST", body: JSON.stringify(armarEntrada(p)), headers: { "Content-Type": "application/json" } },
    llamar,
  );
  return r.ok ? { ok: true, datos: r.datos.run_id } : r;
}

/** «ig_carrusel_pasos_capsula_6slides» → «Cápsula». */
const NOMBRES: Record<string, string> = { bento: "Bento aurora", capsula: "Cápsula", collage: "Collage pop", geometrica: "Geométrica", kira: "Aventura Kira", manga: "Manga", neobrutal: "Neo-brutalista", oscuro: "Oscuro", y2k: "Cromo Y2K" };

/**
 * Descripción para la tarjeta: sin lo que ya dicen el nombre y el formato («Carrusel de lista de pasos estilo
 * cápsula, …» → «Claro y azul, con formas redondeadas»). La completa queda en el tooltip.
 */
export function descripcionCorta(desc: string): string {
  const corta = desc.replace(/^carrusel\s+(t[eé]cnico\s+)?(de\s+)?lista\s+de\s+pasos\s+(estilo\s+[^,]+,\s*)?/i, "").trim();
  return corta ? corta.charAt(0).toUpperCase() + corta.slice(1) : desc;
}

/** Nombre corto de una paleta: «Neón (violeta y cian)» → «Neón». */
export const nombreCorto = (nombre: string) => nombre.split(/\s|\(/)[0] || nombre;

/**
 * Resumen de una línea de lo que se va a generar, para la barra fija del ▶: «Manga · Neón · 6 slides + Reel».
 * Se lee de un vistazo sin volver a subir por el formulario.
 */
export function resumenPedido(p: Pedido, plantilla?: Plantilla): string {
  if (esReelSolo(p)) return "Reel · video 9:16";
  const partes: string[] = [];
  if (p.pieza === "poster") partes.push(rotuloPieza("Póster", { plantilla: p.poster?.plantilla }), "1 página");
  else {
    partes.push(plantilla ? nombrePlantilla(plantilla.id) : "Diseño automático");
    const v = plantilla?.variantes?.find((x) => x.id === p.variante);
    if (v) partes.push(nombreCorto(v.nombre));
    partes.push("6 slides");
  }
  return partes.join(" · ") + (p.video !== undefined ? " + Reel" : "");
}

export function nombrePlantilla(id: string): string {
  const estilo = /_pasos_([a-z0-9]+)_/.exec(id)?.[1] ?? id;
  return NOMBRES[estilo] ?? estilo.charAt(0).toUpperCase() + estilo.slice(1);
}
