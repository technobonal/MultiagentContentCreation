// Tipos del guion de escenas (storyboard). En RM1-b pasa a ser un contrato
// en contracts/video/ y lo valida el backend antes del render.
import { FPS } from "./medidas";
import { planDeVideo } from "./sonido/sincronia";

export type Estilo = "poster_plano" | "tipografia_cinetica" | "efectos_texto" | "shonen" | "acido" | "subtitulos" | "cristal" | "zine" | "cromo" | "garabato";

// F1: foto REAL que el carrusel ya colocó (solo rutas del run: /api/runs/{id}/imagenes/{ref}).
export type Imagen = { src: string; alt: string };

// Cuánto se achica la letra de una escena cuyo texto no entró (scripts/revisar.mjs). La pone el render, no el contrato.
// `talla` es el tamaño que eligió la persona: la copia Video.tsx desde `guion.tamano_letra`.
type Ajuste = { letra?: number; talla?: TamanoLetra };

/** TL3 · El tamaño de letra de la pieza (contracts/common.schema.json `tamano_letra`). */
export type TamanoLetra = "pequena" | "mediana" | "grande";

export type EscenaPortada = Ajuste & { tipo: "portada"; texto: string; destacar?: string; imagen?: Imagen; segundos: number };
// Un slide sin número: se anima como la portada, con su frase destacada.
export type EscenaFrase = Ajuste & { tipo: "frase"; texto: string; destacar?: string; imagen?: Imagen; segundos: number };
export type EscenaDato = Ajuste & {
  tipo: "dato";
  texto: string;
  destacar: string;
  numero: number;
  unidad: string;
  imagen?: Imagen;
  segundos: number;
};
export type EscenaCierre = Ajuste & { tipo: "cierre"; texto: string; segundos: number };
export type Escena = EscenaPortada | EscenaFrase | EscenaDato | EscenaCierre;

// R1: letras con efecto en la portada (las mismas del carrusel y el póster). Sin `efecto`, la letra de siempre.
/** R2 · Estilos cuyo título grande ya lleva el efecto (los demás lo ignoran hasta sumarlo). */
export const ESTILOS_CON_EFECTO: readonly string[] = ["tipografia_cinetica", "poster_plano", "acido", "efectos_texto", "cromo", "shonen", "subtitulos", "cristal", "zine", "garabato"];

/** R2 · Dónde puede ir el efecto: portada y frases, la cifra gigante del dato y las palabras gigantes del cierre. */
export type LugarEfecto = "titulo" | "cifra" | "cierre";

/** El efecto del guion si va en ese lugar (sin `efecto_en`, va en todos). */
export const efectoEn = (guion: Guion, lugar: LugarEfecto): EfectoReel | undefined =>
  guion.efecto && (!guion.efecto_en || guion.efecto_en.includes(lugar)) ? guion.efecto : undefined;

/** R2 · Los efectos de letra del contrato (common.schema.json `efecto_id`), los mismos del carrusel. */
export type EfectoReel =
  | "marcador" | "bloque3d" | "corte" | "trama" | "holografico" | "globo" | "aurora" | "neon"
  | "purpurina" | "galaxia" | "lava" | "liquido" | "inflado" | "peluche" | "gelatina" | "eclipse";

/** E4-3 · Lo que suma la marca de la persona en el cierre: su logo y su @usuario (sin la @). */
export type Firma = { usuario?: string; logo?: Imagen };

// S3: pista de la biblioteca (video/public/sonido/musica.json). Sin `musica`, el video va callado como antes.
export type Musica = { pista: string };

export type Guion = {
  estilo: Estilo;
  efecto?: EfectoReel;
  efecto_en?: LugarEfecto[]; // R2: dónde va el efecto (ausente = en todos)
  tamano_letra?: TamanoLetra; // TL3: el de la pieza (ausente = mediana)
  musica?: Musica;
  formato: "reel_9x16";
  marca: string;
  firma?: Firma; // E4-3: la pieza lleva la marca de la persona (ausente = firma Fidalia)
  atribucion: string;
  escenas: Escena[];
};

export { ALTO, ANCHO, CUADROS_TRANSICION, FPS } from "./medidas";

export const cuadrosDeEscena = (e: Escena): number => Math.round(e.segundos * FPS);

// Duración en cuadros. Con música, las escenas se estiran o acortan hasta el compás más cercano (sonido/sincronia.ts).
export const duracionTotal = (g: Guion): number => planDeVideo(g).total;
