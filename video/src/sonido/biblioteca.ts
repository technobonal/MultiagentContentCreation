// S2 · Biblioteca de sonido (CC0 y CC BY con crédito). Los datos los genera video/scripts/analizar_pistas.py; acá solo se leen.
import musica from "../../public/sonido/musica.json";
import efectos from "../../public/sonido/efectos.json";

export type Pista = {
  id: string;
  titulo: string;
  autor: string;
  animo: string;
  archivo: string; // relativo a video/public (staticFile)
  duracion: number; // s
  bpm: number;
  golpes: number[]; // s, desde el inicio del recorte
  compases: number[]; // s, el «uno» de cada compás (subconjunto de golpes)
  credito?: string; // solo CC BY: «Música: «título» de autor · CC BY x.x», se muestra en el cierre
};

export type Efecto = { id: string; uso: string; archivo: string; duracion: number };

export const PISTAS: readonly Pista[] = musica as Pista[];
export const EFECTOS: readonly Efecto[] = efectos as Efecto[];

export const pistaPorId = (id: string | undefined): Pista | undefined => PISTAS.find((p) => p.id === id);
/** Crédito que la licencia exige mostrar (CC BY); undefined si la pista es CC0 o no hay música. */
export const creditoMusica = (pista: string | undefined): string | undefined => pistaPorId(pista)?.credito;

export const efectoPorId = (id: string): Efecto | undefined => EFECTOS.find((e) => e.id === id);
