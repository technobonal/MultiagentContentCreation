/**
 * SD1f-2 · Vista previa de la plantilla (lógica pura, sin React): la plantilla REAL con texto de ejemplo.
 *
 * Genérica a propósito: trabaja con cualquier SVG que tenga sus páginas como `<g id="slide-N" class="slide">` (hoy el
 * carrusel de 6; mañana el póster de 1). Nunca inventa contenido de la fuente: el texto es de ejemplo y lo dice.
 */
import type { Idioma } from "./api.ts";

export interface Pagina {
  numero: number;
  rol: string; // data-rol del grupo (gancho, desarrollo, cierre...)
}

const ROLES: Record<string, string> = {
  gancho: "Portada",
  segundo_gancho: "Segundo gancho",
  desarrollo: "Desarrollo",
  cierre: "Cierre",
  fuentes: "Fuentes",
};

export const nombreRol = (rol: string) => ROLES[rol] ?? "Slide";

/** Las páginas del SVG en orden (ignora el molde `slide-N`). */
export function paginasDe(svg: string): Pagina[] {
  const paginas: Pagina[] = [];
  for (const m of svg.matchAll(/<g\b[^>]*\bid="slide-(\d+)"[^>]*>/g)) {
    const rol = /\bdata-rol="([^"]*)"/.exec(m[0])?.[1] ?? "";
    paginas.push({ numero: Number(m[1]), rol });
  }
  return paginas.sort((a, b) => a.numero - b.numero);
}

const EJEMPLOS: Record<Idioma, Record<string, string>> = {
  es: {
    titulo: "Tu título va acá",
    subtitulo: "Una bajada corta que invita a seguir",
    cuerpo: "El texto de cada paso sale de tu fuente, verificado frase por frase.",
    cta: "Guardalo para después",
    sello_revision: "Texto de ejemplo",
    fuente_atribucion: "Autor de la fuente",
    // PO1-d2: campos del póster (genéricos a propósito: nunca parecen datos reales).
    tipo_evento: "Tipo de evento",
    cuando: "Día y hora del evento",
    donde: "Lugar del evento",
    quien: "Quién lo presenta",
    bajada: "Una frase que explica el mensaje",
    oferta: "Tu oferta",
  },
  "pt-BR": {
    titulo: "Seu título vai aqui",
    subtitulo: "Um subtítulo curto que convida a continuar",
    cuerpo: "O texto de cada passo vem da sua fonte, verificado frase por frase.",
    cta: "Salve para depois",
    sello_revision: "Texto de exemplo",
    fuente_atribucion: "Autor da fonte",
    tipo_evento: "Tipo de evento",
    cuando: "Dia e hora do evento",
    donde: "Local do evento",
    quien: "Quem apresenta",
    bajada: "Uma frase que explica a mensagem",
    oferta: "Sua oferta",
  },
};

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * El SVG listo para mostrar la página `numero`: marcadores de texto con el ejemplo del idioma (la atribución y la
 * licencia, con lo que la persona ya escribió) y solo esa página activa.
 */
export function prepararPagina(
  svg: string,
  numero: number,
  idioma: Idioma,
  credito: { atribucion?: string; licencia?: string } = {},
  fotos: readonly (string | null)[] = [],
): string {
  const ejemplos: Record<string, string> = {
    ...EJEMPLOS[idioma],
    ...(credito.atribucion?.trim() ? { fuente_atribucion: credito.atribucion.trim() } : {}),
    fuente_licencia: credito.licencia?.trim() ?? "",
  };
  // Solo el texto visible (`>{{campo}}`): los atributos `data-campo="{{campo}}"` quedan intactos.
  const conTexto = svg.replace(/>(\s*)\{\{([a-z_0-9]+)\}\}/g, (_, espacio: string, campo: string) =>
    campo.startsWith("imagen_") ? `>${espacio}` : `>${espacio}${escapar(ejemplos[campo] ?? "")}`,
  );
  return conFotos(conTexto, fotos)
    // Sin los @font-face del SVG: la app ya declara esas tipografías una vez (base.css). Reinyectarlos en cada cambio
    // hacía recargar la letra de TODA la página, que «saltaba» al tocar un color.
    .replace(/@font-face\s*\{[^}]*\}/g, "")
    .replace(/(<g\b[^>]*\bclass="slide)\s+activo"/g, '$1"')
    .replace(new RegExp(`(<g\\b[^>]*\\bid="slide-${numero}"[^>]*\\bclass="slide)"`), '$1 activo"');
}

/** SD1f-5 · Los campos de imagen del SVG en orden de aparición (= orden de slide), sin repetir. */
export function huecosDeImagen(svg: string): string[] {
  const campos = [...svg.matchAll(/data-campo="\{\{(imagen_[a-z_0-9]+)\}\}"/g)].map((m) => m[1] ?? "");
  return [...new Set(campos)];
}

/**
 * SD1f-5 · Pone cada URL en el <image> de su hueco, en orden de slide (la 1.ª en la portada), como hará el director
 * de arte. El <image> ya trae `preserveAspectRatio="… slice"`: el navegador recorta la foto al hueco.
 */
export function conFotos(svg: string, urls: readonly (string | null)[]): string {
  let salida = svg;
  huecosDeImagen(svg).forEach((campo, i) => {
    if (!urls[i]) return; // null: ese hueco no lleva foto tuya
    const grupo = salida.indexOf(`data-campo="{{${campo}}}"`);
    const imagen = salida.indexOf("<image", grupo);
    if (grupo < 0 || imagen < 0) return;
    const fin = imagen + "<image".length;
    salida = `${salida.slice(0, fin)} href="${escapar(urls[i] ?? "")}"${salida.slice(fin)}`;
  });
  return salida;
}
