/**
 * textosDelReel.ts — RV6 · «Corregir texto» también con el Reel a la vista (pedido de Frank, 2027-01-01).
 *
 * Cada escena dice una frase entera de la pieza (el servidor no acepta otra cosa), así que corregir la frase es corregir
 * la pieza. Acá se sabe qué campos dice el Reel y se lleva el texto nuevo al guion del Director, sin armarlo otra vez.
 */
import type { Escena, Guion } from "@video/guion";
import { claveCampo } from "../lienzo/aprobacion.ts";
import { unirCampos } from "../lienzo/moldes.ts";
import { CIERRE_POR_DEFECTO, destacarDeTitulo, escenaDeTexto, MAX_CIERRE, segundosParaLeer } from "./guionDesdeEstado.ts";

export type TextosPieza = Readonly<Record<number, Readonly<Record<string, string>>>>;

const NOMBRE: Record<Escena["tipo"], string> = { portada: "Portada", frase: "Frase", dato: "Dato", cierre: "Cierre" };
const limpio = (t: string | undefined) => (t ?? "").replace(/\s+/g, " ").trim();

/** Los campos de la pieza que se leen en el Reel, en el orden de las escenas, con el nombre de la miniatura. */
export function camposDelReel(guion: Guion, textos: TextosPieza): { slide: number; campo: string; nombre: string }[] {
  const salida = new Map<string, { slide: number; campo: string; nombre: string }>();
  guion.escenas.forEach((escena, i) => {
    const texto = limpio(escena.texto);
    for (const [slide, campos] of Object.entries(textos)) {
      const unidos = unirCampos(campos);
      const campo = Object.keys(unidos).find((c) => limpio(unidos[c]) === texto);
      if (campo === undefined) continue;
      // Un molde junta dos campos en una frase («15» + «minutos…»): se corrigen los dos.
      const partes = Object.keys(campos).filter((c) => c === campo || (!(c in unidos) && texto.startsWith(limpio(campos[c]))));
      for (const c of partes) {
        const clave = claveCampo(Number(slide), c);
        if (!salida.has(clave)) salida.set(clave, { slide: Number(slide), campo: c, nombre: `${i + 1} · ${NOMBRE[escena.tipo]}` });
      }
      break;
    }
  });
  return [...salida.values()];
}

function conTexto(escena: Escena, texto: string): Escena {
  if (escena.tipo === "cierre") return { ...escena, texto: texto.length <= MAX_CIERRE ? texto : CIERRE_POR_DEFECTO };
  const segundos = Math.max(escena.segundos, segundosParaLeer(texto));
  const sigue = escena.destacar !== undefined && texto.includes(escena.destacar);
  if (escena.tipo === "dato") {
    if (sigue) return { ...escena, texto, segundos };
    const nueva = escenaDeTexto(texto); // cambió la cifra, o ya no hay
    return { ...nueva, ...(escena.imagen ? { imagen: escena.imagen } : {}), segundos: Math.max(escena.segundos, nueva.segundos) } as Escena;
  }
  return { ...escena, texto, segundos, ...(escena.destacar !== undefined && !sigue ? { destacar: destacarDeTitulo(texto) } : {}) };
}

/** El guion con las frases corregidas en su lugar: mismas escenas, fotos, diseño y música. */
export function conTextosNuevos(guion: Guion, antes: TextosPieza, despues: TextosPieza): Guion {
  const cambios = new Map<string, string>();
  for (const [slide, campos] of Object.entries(antes)) {
    const nuevos = unirCampos(despues[Number(slide)]);
    for (const [campo, viejo] of Object.entries(unirCampos(campos))) {
      const nuevo = limpio(nuevos[campo]);
      if (nuevo && nuevo !== limpio(viejo)) cambios.set(limpio(viejo), nuevo);
    }
  }
  return {
    ...guion,
    escenas: guion.escenas.map((e) => {
      const nuevo = cambios.get(limpio(e.texto));
      return nuevo === undefined ? e : conTexto(e, nuevo);
    }),
  };
}
