/**
 * Tipo de publicación del carrusel: qué quiere hacer la persona. Decide qué diseños se recomiendan (`ideal_para` de
 * cada ficha) y, con «Automática», cuál elige el backend. Nunca bloquea: un diseño que no encaja solo se avisa.
 */
export type Publicacion = "tutorial" | "tips" | "promocion" | "marca" | "noticia" | "educativo" | "infantil";

export const PUBLICACIONES: readonly { id: Publicacion; nombre: string; ejemplo: string; icono: string }[] = [
  { id: "tutorial", nombre: "Tutorial", ejemplo: "Explicar algo paso a paso", icono: "①" },
  { id: "tips", nombre: "Tips y datos", ejemplo: "Consejos rápidos o cifras", icono: "✱" },
  { id: "promocion", nombre: "Promoción", ejemplo: "Un producto, un proyecto o un lanzamiento", icono: "◆" },
  { id: "marca", nombre: "Marca", ejemplo: "Valores e inspiración", icono: "✦" },
  { id: "noticia", nombre: "Noticia", ejemplo: "Una novedad o un anuncio", icono: "◉" },
  { id: "educativo", nombre: "Educativo", ejemplo: "Enseñar un tema en clase o para estudiar", icono: "✎" },
  { id: "infantil", nombre: "Infantil", ejemplo: "Contenido para chicos, simple y divertido", icono: "★" },
];

export const nombrePublicacion = (id: string | null | undefined): string | undefined => PUBLICACIONES.find((p) => p.id === id)?.nombre;

/** El tipo de un póster en palabras (su plantilla dice cuál es en `tipo_mensaje`). */
export const NOMBRE_TIPO_POSTER: Readonly<Record<string, string>> = { evento: "Evento", promocion: "Promoción", mensaje_central: "Mensaje central" };

/**
 * «Póster · Promoción», «Carrusel · Tips y datos»: qué pieza es y para qué (pedido de Frank, 2027-01-01). El tipo de un
 * póster sale del nombre de su plantilla, así también lo dicen los que ya estaban hechos. Sin tipo, solo la pieza.
 */
export function rotuloPieza(pieza: string, { publicacion, plantilla }: { publicacion?: string | null | undefined; plantilla?: string | null | undefined }): string {
  const clave = /^poster_(evento|promo|mensaje|foto)/.exec(plantilla ?? "")?.[1];
  const tipo = clave
    ? NOMBRE_TIPO_POSTER[{ evento: "evento", promo: "promocion" }[clave] ?? "mensaje_central"]
    : nombrePublicacion(publicacion);
  return tipo ? `${pieza} · ${tipo}` : pieza;
}

type ConIdeal = { id: string; ideal_para?: readonly string[] };

/** ¿Se recomienda este diseño para el tipo elegido? Sin tipo elegido no se recomienda nada. */
export const recomendada = (p: ConIdeal, publicacion: Publicacion | undefined): boolean =>
  publicacion !== undefined && (p.ideal_para ?? []).includes(publicacion);

/**
 * Póster · Diseños que le van a cada tipo (claves de `disenoDeCarrusel`). Evento: bloques donde fecha y lugar se
 * encuentran de un vistazo. Promoción: los mismos que en el carrusel. Mensaje central: una sola frase protagonista.
 */
const DISENOS_POSTER: Record<string, readonly string[]> = {
  evento: ["bento", "geometrica", "y2k"],
  promocion: ["geometrica", "neobrutal", "y2k"],
  mensaje_central: ["capsula", "collage", "oscuro"],
};
export const recomendadoEnPoster = (tipo: string | undefined, diseno: string | null): boolean =>
  diseno !== null && (DISENOS_POSTER[tipo ?? ""] ?? []).includes(diseno);

/**
 * Aviso cuando el diseño elegido no encaja con el tipo de publicación, con el primero recomendado para cambiar de un
 * toque. null: no hay nada que avisar («Automática», sin tipo, o el diseño ya encaja).
 */
export function avisoDiseno<T extends ConIdeal>(
  elegida: T | undefined,
  publicacion: Publicacion | undefined,
  plantillas: readonly T[],
): { sugerida: T | undefined; tipo: string } | null {
  if (!elegida || !publicacion || recomendada(elegida, publicacion)) return null;
  const tipo = PUBLICACIONES.find((x) => x.id === publicacion)?.nombre.toLocaleLowerCase() ?? publicacion;
  return { sugerida: plantillas.find((p) => recomendada(p, publicacion)), tipo };
}
