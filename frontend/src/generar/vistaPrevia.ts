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
  },
  "pt-BR": {
    titulo: "Seu título vai aqui",
    subtitulo: "Um subtítulo curto que convida a continuar",
    cuerpo: "O texto de cada passo vem da sua fonte, verificado frase por frase.",
    cta: "Salve para depois",
    sello_revision: "Texto de exemplo",
    fuente_atribucion: "Autor da fonte",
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
  return conTexto
    // Sin los @font-face del SVG: la app ya declara esas tipografías una vez (base.css). Reinyectarlos en cada cambio
    // hacía recargar la letra de TODA la página, que «saltaba» al tocar un color.
    .replace(/@font-face\s*\{[^}]*\}/g, "")
    .replace(/(<g\b[^>]*\bclass="slide)\s+activo"/g, '$1"')
    .replace(new RegExp(`(<g\\b[^>]*\\bid="slide-${numero}"[^>]*\\bclass="slide)"`), '$1 activo"');
}
