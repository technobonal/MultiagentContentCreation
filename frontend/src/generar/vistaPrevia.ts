/**
 * SD1f-2 · Vista previa de la plantilla (lógica pura, sin React): la plantilla REAL con texto de ejemplo.
 *
 * Genérica a propósito: trabaja con cualquier SVG que tenga sus páginas como `<g id="slide-N" class="slide">` (hoy el
 * carrusel de 6; mañana el póster de 1). Nunca inventa contenido de la fuente: el texto es de ejemplo y lo dice.
 */
import { trozoClave } from "../lienzo/efectos.ts";
import { licenciaPublica } from "../lienzo/licencia.ts";
import type { Molde, TamanoLetra } from "../timeline/types.ts";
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
/** Sin comentarios: una plantilla puede citar «<g id="slide-1" …>» en su encabezado (el póster con foto lo hace). */
const sinComentarios = (svg: string) => svg.replace(/<!--[\s\S]*?-->/g, "");

export function paginasDe(svg: string): Pagina[] {
  const paginas: Pagina[] = [];
  for (const m of sinComentarios(svg).matchAll(/<g\b[^>]*\bid="slide-(\d+)"[^>]*>/g)) {
    const rol = /\bdata-rol="([^"]*)"/.exec(m[0])?.[1] ?? "";
    paginas.push({ numero: Number(m[1]), rol });
  }
  return paginas.sort((a, b) => a.numero - b.numero);
}

const EJEMPLOS: Record<Idioma, Record<string, string>> = {
  es: {
    titulo: "Tu título va aquí",
    subtitulo: "Una bajada corta que invita a seguir",
    cuerpo: "El texto de cada paso sale de tu documento, verificado frase por frase.",
    cta: "Guárdalo para después",
    sello_revision: "Texto de ejemplo",
    fuente_atribucion: "Autor del documento",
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

/** Textos de ejemplo de los slides especiales: pisan a los de arriba en su página. */
const EJEMPLOS_MOLDE: Record<Idioma, Record<Molde, Record<string, string>>> = {
  es: {
    dato: { numero: "15", titulo: "minutos de lectura", cuerpo: "La cifra más fuerte de tu documento, a toda página." },
    comparacion: {
      titulo: "No son lo mismo", lado_a: "Esto", lado_b: "Aquello",
      texto_a: "Lo que tu documento dice de la primera cosa.", texto_b: "Lo que tu documento dice de la segunda.",
    },
    lista: {
      titulo: "Lo que no puede faltar", punto_1: "El primer punto de tu documento", punto_2: "El segundo, igual de corto",
      punto_3: "El tercero, para guardar", punto_4: "Y el que falta marcar",
    },
    carta: {
      titulo: "Tu tema", rasgo_1: "Un rasgo que da tu documento", rasgo_2: "Otro rasgo, igual de corto",
      rasgo_3: "Y el tercero para guardar", cuerpo: "Lo que mejor hace, según tu documento, en una frase.",
    },
  },
  "pt-BR": {
    dato: { numero: "15", titulo: "minutos de leitura", cuerpo: "O número mais forte da sua fonte, em página inteira." },
    comparacion: {
      titulo: "Não são a mesma coisa", lado_a: "Isto", lado_b: "Aquilo",
      texto_a: "O que a sua fonte diz da primeira coisa.", texto_b: "O que a sua fonte diz da segunda.",
    },
    lista: {
      titulo: "O que não pode faltar", punto_1: "O primeiro ponto da sua fonte", punto_2: "O segundo, bem curto",
      punto_3: "O terceiro, para salvar", punto_4: "E o que falta marcar",
    },
    carta: {
      titulo: "Seu tema", rasgo_1: "Um traço que a fonte traz", rasgo_2: "Outro traço, bem curto",
      rasgo_3: "E o terceiro para salvar", cuerpo: "O que faz de melhor, segundo a sua fonte, em uma frase.",
    },
  },
};

/** TL1 · Ganchos de ejemplo de la portada según el tamaño: cortos en la grande, como en un post que frena el scroll. */
const GANCHOS: Record<Idioma, Record<Exclude<TamanoLetra, "mediana">, Record<string, string>>> = {
  es: {
    pequena: { titulo: "Menos ruido, más ideas", subtitulo: "Una bajada corta que invita a seguir" },
    grande: { titulo: "Para. Mira esto.", subtitulo: "Tu gancho, en pocas palabras" },
  },
  "pt-BR": {
    pequena: { titulo: "Menos ruído, mais ideias", subtitulo: "Um subtítulo curto que convida a continuar" },
    grande: { titulo: "Pare. Olha isso.", subtitulo: "Seu gancho, em poucas palavras" },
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
  molde?: Molde,
  tamano: TamanoLetra = "mediana",
): string {
  const ejemplos: Record<string, string> = {
    ...EJEMPLOS[idioma],
    ...(numero === 1 && tamano !== "mediana" ? GANCHOS[idioma][tamano] : {}),
    ...(molde ? EJEMPLOS_MOLDE[idioma][molde] : {}),
    ...(credito.atribucion?.trim() ? { fuente_atribucion: credito.atribucion.trim() } : {}),
    fuente_licencia: licenciaPublica(credito.licencia),
  };
  // Solo el texto visible (`>{{campo}}`): los atributos `data-campo="{{campo}}"` quedan intactos.
  const conTexto = sinComentarios(svg).replace(/>(\s*)\{\{([a-z_0-9]+)\}\}/g, (_, espacio: string, campo: string) =>
    campo.startsWith("imagen_") ? `>${espacio}` : `>${espacio}${escapar(ejemplos[campo] ?? "")}`,
  )
    // Las capas de color de un título (remate, efectos) repiten el texto desde `data-texto`.
    .replace(/data-texto="\{\{([a-z_0-9]+)\}\}"/g, (_, campo: string) => `data-texto="${escapar(ejemplos[campo] ?? "")}"`)
    .replace(/(class="[^"]*\befecto-marcador\b[^"]*"[^>]*>)([^<]+)/g, (_, div: string, texto: string) => {
      const clave = div.includes("numero") ? texto : trozoClave(texto);
      const i = texto.lastIndexOf(clave);
      return `${div}${texto.slice(0, i)}<span class="marca-efecto">${clave}</span>${texto.slice(i + clave.length)}`;
    });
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
