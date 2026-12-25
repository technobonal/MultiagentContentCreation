// Catálogo de estilos de video: lo que ve la persona en la galería para elegir.
// Sumar un estilo = un componente de escenas + una entrada aquí (el orden es el de la galería: los primeros son los
// destacados del formulario).
// Regla de producto (2026-12-15): un estilo nuevo no puede tardar más de 1,3× lo que tarda Póster plano en dibujar los
// cuadros (medirlo con el log «Render por fase») y evita filtros pesados por cuadro (blur grande, drop-shadow, mezclas).
import type { Estilo } from "../guion";

/** E1 · El tono con que la galería filtra los estilos (un estilo puede tener varios). */
export type Tono = "energico" | "elegante" | "minimal" | "corporativo";

export const TONOS: readonly { id: Tono; nombre: string }[] = [
  { id: "energico", nombre: "Enérgico" },
  { id: "elegante", nombre: "Elegante" },
  { id: "minimal", nombre: "Minimal" },
  { id: "corporativo", nombre: "Corporativo" },
];

/** R3 · Tipos de publicación (publicacion_id del contrato) para los que se recomienda cada estilo. */
export type TipoPublicacion = "tutorial" | "tips" | "promocion" | "marca" | "noticia" | "educativo" | "infantil";

export type FichaEstilo = {
  id: Estilo; nombre: string; descripcion: string; tonos: readonly Tono[]; ideal_para: readonly TipoPublicacion[];
};

export const CATALOGO_ESTILOS: readonly FichaEstilo[] = [
  {
    id: "tipografia_cinetica",
    nombre: "Tipografía cinética",
    descripcion: "Palabras que golpean sobre una aurora en movimiento",
    tonos: ["energico"],
    ideal_para: ["tips", "noticia"],
  },
  {
    id: "efectos_texto",
    nombre: "Efectos de texto",
    descripcion: "Revelados, rebotes y contornos que se rellenan",
    tonos: ["energico", "elegante"],
    ideal_para: ["marca", "promocion"],
  },
  {
    id: "shonen",
    nombre: "Shōnen",
    descripcion: "Manga de acción: líneas de impacto, onomatopeyas y globos",
    tonos: ["energico"],
    ideal_para: ["promocion", "infantil"],
  },
  {
    id: "acido",
    nombre: "Ácido",
    descripcion: "Brutalismo lima y negro: letras estiradas, cintas y glitch",
    tonos: ["energico", "minimal"],
    ideal_para: ["noticia"],
  },
  {
    id: "subtitulos",
    nombre: "Subtítulos virales",
    descripcion: "Subtítulos gigantes palabra por palabra, como los creadores",
    tonos: ["energico", "corporativo"],
    ideal_para: ["tutorial", "tips", "educativo"],
  },
  {
    id: "cristal",
    nombre: "Cristal líquido",
    descripcion: "Vidrio líquido que refracta una lava de color, con rebote de gelatina",
    tonos: ["elegante", "energico"],
    ideal_para: ["promocion", "marca"],
  },
  {
    id: "zine",
    nombre: "Zine",
    descripcion: "Collage punk: letras recortadas, cinta, fotocopia y sello de tinta",
    tonos: ["energico"],
    ideal_para: ["marca"],
  },
  {
    id: "cromo",
    nombre: "Y2K cromo",
    descripcion: "Letras de cromo líquido, grilla de neón, burbujas y destellos",
    tonos: ["energico", "elegante"],
    ideal_para: ["promocion"],
  },
  {
    id: "garabato",
    nombre: "Garabato naif",
    descripcion: "Cuaderno con garabatos que tiemblan y letra a mano que se escribe sola",
    tonos: ["energico", "minimal"],
    ideal_para: ["infantil", "educativo", "tutorial"],
  },
  {
    id: "poster_plano",
    nombre: "Póster plano",
    descripcion: "Formas geométricas, 3 colores y sombra dura",
    tonos: ["minimal", "corporativo"],
    ideal_para: ["tutorial", "tips", "noticia", "educativo"],
  },
];
