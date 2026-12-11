// Catálogo de estilos de video: lo que ve la persona en la galería para elegir.
// Sumar un estilo = un componente de escenas + una entrada aquí.
import type { Estilo } from "../guion";

export type FichaEstilo = { id: Estilo; nombre: string; descripcion: string };

export const CATALOGO_ESTILOS: readonly FichaEstilo[] = [
  { id: "tipografia_cinetica", nombre: "Tipografía cinética", descripcion: "Palabras que golpean sobre una aurora en movimiento" },
  { id: "poster_plano", nombre: "Póster plano", descripcion: "Formas geométricas, 3 colores y sombra dura" },
];
