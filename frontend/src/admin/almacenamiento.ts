/**
 * SD2 · «Almacenamiento OCI» (solo el administrador): los datos de /api/admin/almacenamiento y las cuentas de la
 * pantalla, en lógica pura (se prueba sin React).
 */
import { pedir } from "../cuenta/sesion";

export interface Total {
  bytes: number;
  archivos: number;
}

export type Tipo = "videos" | "fotos" | "runs" | "aprendizaje" | "cuentas" | "otros";

export interface UsoUsuario {
  nombre: string;
  email: string;
  videos: number;
  fotos: number;
  runs: number;
  bytes: number;
}

export interface Informe {
  lugar: string; // "oci" | "local"
  medido: string;
  limite_bytes: number;
  total: Total;
  otros_proyectos: Total;
  tipos: ({ tipo: Tipo } & Total)[];
  videos: { cantidad: number; bytes_medio: number; vencen_dias: number };
  dias: ({ dia: string } & Total)[];
  usuarios: { total: number; nuevos: number; filas: UsoUsuario[]; sin_cuenta_bytes: number };
  en_disco: Total;
}

export const leerAlmacenamiento = (refrescar = false) =>
  pedir<Informe>(`/api/admin/almacenamiento${refrescar ? "?refrescar=1" : ""}`);

export const NOMBRE_TIPO: Record<Tipo, [icono: string, nombre: string]> = {
  videos: ["🎬", "Videos"],
  fotos: ["🖼️", "Fotos"],
  runs: ["📄", "Carruseles y textos"],
  aprendizaje: ["🧠", "Métricas y lecciones"],
  cuentas: ["👤", "Cuentas"],
  otros: ["📦", "Otros"],
};

const numero = (n: number, decimales: number) =>
  n.toLocaleString("es-AR", { maximumFractionDigits: decimales });

/** «148 MB», «1,6 GB»: de a 1024, como mide OCI. */
export function tamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const unidades = ["KB", "MB", "GB", "TB"];
  let valor = bytes / 1024;
  let i = 0;
  while (valor >= 1023.5 && i < unidades.length - 1) {
    valor /= 1024;
    i++;
  }
  return `${numero(valor, valor < 10 || i >= 2 ? 1 : 0)} ${unidades[i]}`;
}

/** «0,8 %»; lo que existe nunca se muestra como «0 %». */
export function porcentaje(parte: number, todo: number): string {
  const p = todo > 0 ? (parte / todo) * 100 : 0;
  if (p > 0 && p < 0.1) return "<0,1 %";
  return `${numero(p, p < 10 ? 1 : 0)} %`;
}

export type Nivel = "bien" | "planear" | "escalar";

export interface Capacidad {
  usado: number; // la plataforma + los otros proyectos del bucket: comparten el límite
  libre: number;
  fraccion: number; // 0..1 (tope 1, para la barra)
  nivel: Nivel;
  titulo: string;
  consejo: string;
}

/** Cuándo escalar: hasta 70 % hay aire, desde 70 % conviene planearlo, desde 90 % es ahora. */
export function capacidad(d: Informe): Capacidad {
  const usado = d.total.bytes + d.otros_proyectos.bytes;
  const real = d.limite_bytes > 0 ? usado / d.limite_bytes : 1;
  const libre = Math.max(0, d.limite_bytes - usado);
  const caben = d.videos.bytes_medio > 0 ? Math.floor(libre / d.videos.bytes_medio) : null;
  const espacio = caben === null ? "" : ` Entran unos ${numero(caben, 0)} videos más.`;
  const [nivel, titulo, consejo]: [Nivel, string, string] =
    real >= 0.9
      ? ["escalar", "Es momento de escalar", `Queda poco lugar: ampliá el plan de OCI antes de sumar usuarios.${espacio}`]
      : real >= 0.7
        ? ["planear", "Andá planeando", `Pasaste el 70 %: decidí ahora si ampliás el plan o guardás los videos menos días.${espacio}`]
        : ["bien", "No hace falta escalar", `Hay lugar de sobra.${espacio}`];
  return { usado, libre, fraccion: Math.min(1, real), nivel, titulo, consejo };
}

/** «21 dic», sin que la zona horaria corra el día. */
export function diaCorto(dia: string): string {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
}

export const archivos = (n: number) => `${numero(n, 0)} ${n === 1 ? "archivo" : "archivos"}`;
