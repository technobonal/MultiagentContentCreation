/** «Usuarios» (solo el administrador): los datos de /api/admin/usuarios y la lógica de la pantalla, sin React. */
import { pedir } from "../cuenta/sesion";
import { numero } from "./almacenamiento";

export interface FilaUsuario {
  nombre: string;
  email: string;
  creado: number; // segundos desde 1970
  verificado: boolean;
  plan: string;
  piezas: number;
  ultima: number | null; // cuándo terminó su última pieza
}

export interface ResumenUsuarios {
  total: number;
  nuevos_7: number;
  nuevos_30: number;
  sin_confirmar: number;
  activos_30: number;
  semanas: { desde: string; nuevos: number; total: number }[];
  filas: FilaUsuario[];
}

export const leerUsuarios = () => pedir<ResumenUsuarios>("/api/admin/usuarios");

export const personas = (n: number) => `${numero(n)} ${n === 1 ? "persona" : "personas"}`;

/** «21 dic 2026» */
export const fechaCorta = (segundos: number) =>
  new Date(segundos * 1000).toLocaleDateString("es-AR", { day: "numeric", month: "short", year: "numeric" });

const plano = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Por nombre o email, sin importar tildes ni mayúsculas. */
export function buscarUsuarios(filas: readonly FilaUsuario[], texto: string): FilaUsuario[] {
  const buscado = plano(texto.trim());
  return filas.filter((f) => plano(`${f.nombre} ${f.email}`).includes(buscado));
}
