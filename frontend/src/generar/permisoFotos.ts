/** El permiso de fotos se recuerda POR ARCHIVO: cada PDF tiene sus derechos; uno nuevo vuelve a preguntar. */
import type { PermisoFotos } from "./api.ts";

const PERMISOS = "permisos-fotos";

export function permisoDe(nombre: string): PermisoFotos {
  try {
    const mapa = JSON.parse(localStorage.getItem(PERMISOS) ?? "{}") as Record<string, PermisoFotos>;
    return mapa[nombre] ?? "pendiente";
  } catch {
    return "pendiente";
  }
}

export function recordarPermiso(nombre: string, permiso: PermisoFotos): void {
  try {
    const mapa = JSON.parse(localStorage.getItem(PERMISOS) ?? "{}") as Record<string, PermisoFotos>;
    localStorage.setItem(PERMISOS, JSON.stringify({ ...mapa, [nombre]: permiso }));
  } catch {
    // sin localStorage: se vuelve a preguntar la próxima vez
  }
}
