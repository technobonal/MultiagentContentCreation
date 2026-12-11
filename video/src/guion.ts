// Tipos del guion de escenas (storyboard). En RM1-b pasa a ser un contrato
// en contracts/video/ y lo valida el backend antes del render.

export type Estilo = "poster_plano" | "tipografia_cinetica";

// F1: foto REAL que el carrusel ya colocó (solo rutas del run: /api/runs/{id}/imagenes/{ref}).
export type Imagen = { src: string; alt: string };

export type EscenaPortada = { tipo: "portada"; texto: string; destacar?: string; imagen?: Imagen; segundos: number };
// Un slide sin número: se anima como la portada, con su frase destacada.
export type EscenaFrase = { tipo: "frase"; texto: string; destacar?: string; imagen?: Imagen; segundos: number };
export type EscenaDato = {
  tipo: "dato";
  texto: string;
  destacar: string;
  numero: number;
  unidad: string;
  imagen?: Imagen;
  segundos: number;
};
export type EscenaCierre = { tipo: "cierre"; texto: string; segundos: number };
export type Escena = EscenaPortada | EscenaFrase | EscenaDato | EscenaCierre;

export type Guion = {
  estilo: Estilo;
  formato: "reel_9x16";
  marca: string;
  atribucion: string;
  escenas: Escena[];
};

export const FPS = 30;
export const ANCHO = 1080;
export const ALTO = 1920;
// Cuadros que dura cada transición; se solapan con las escenas vecinas.
export const CUADROS_TRANSICION = 14;

export const cuadrosDeEscena = (e: Escena): number => Math.round(e.segundos * FPS);

export const duracionTotal = (g: Guion): number =>
  g.escenas.reduce((suma, e) => suma + cuadrosDeEscena(e), 0) -
  CUADROS_TRANSICION * Math.max(0, g.escenas.length - 1);
