/** buscarPiezas.ts — UF3 · Buscar y filtrar en «Mis piezas» (lógica pura). */
import { estadoCarrusel, nombreFuente, type Carrusel } from "./misCarruseles.ts";

export type Filtro = "todas" | "decidir" | "aprobadas" | "sin_aprobar";

export const NOMBRE_FILTRO: Readonly<Record<Filtro, string>> = {
  todas: "Todas", decidir: "Por decidir", aprobadas: "Aprobadas", sin_aprobar: "Sin aprobar",
};

const PASA: Readonly<Record<Filtro, (c: Carrusel) => boolean>> = {
  todas: () => true,
  decidir: (c) => estadoCarrusel(c.estado).tono === "accion",
  aprobadas: (c) => c.estado.startsWith("aprobada"),
  sin_aprobar: (c) => estadoCarrusel(c.estado).tono === "error",
};

/** Los filtros que tienen algo que mostrar, con cuántas piezas. */
export function filtrosDe(lista: readonly Carrusel[]): { id: Filtro; cuantas: number }[] {
  return (Object.keys(PASA) as Filtro[])
    .map((id) => ({ id, cuantas: lista.filter(PASA[id]).length })).filter((f) => f.cuantas > 0);
}

const llano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Busca cada palabra en el título y en el documento, sin importar tildes ni mayúsculas. */
export function buscar(lista: readonly Carrusel[], texto: string, filtro: Filtro, titulo: (runId: string) => string): Carrusel[] {
  const palabras = llano(texto).split(/\s+/).filter(Boolean);
  return lista.filter((c) => {
    if (!PASA[filtro](c)) return false;
    const donde = llano(`${titulo(c.run_id)} ${nombreFuente(c.fuente)}`);
    return palabras.every((p) => donde.includes(p));
  });
}
