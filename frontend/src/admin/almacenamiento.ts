/**
 * SD2 · «Almacenamiento OCI» (solo el administrador): los datos de /api/admin/almacenamiento y las cuentas de la
 * pantalla, en lógica pura (se prueba sin React).
 */
import { pedir } from "../cuenta/sesion";

export interface Total {
  bytes: number;
  archivos: number;
}

export type Tipo = "videos" | "fotos" | "fuentes" | "runs" | "aprendizaje" | "cuentas" | "otros";

export interface UsoUsuario {
  nombre: string;
  email: string;
  videos: number;
  fotos: number;
  fuentes: number;
  runs: number;
  bytes: number;
}

/** Pedidos a Object Storage de toda la cuenta de OCI en el mes, según Oracle. */
export interface Pedidos {
  mes: number;
  limite: number;
  reinicia: string; // AAAA-MM-DD
  tipos: { guardar: number; leer: number; listar: number; otros: number };
  por_dia: number | null; // promedio de la última semana; null si todavía no hay una semana de uso
  proyeccion: number | null; // cómo cerraría el mes a ese ritmo
}

export interface Informe {
  lugar: string; // "oci" | "local"
  medido: string;
  limite_bytes: number;
  total: Total;
  otros_proyectos: Total;
  pedidos: Pedidos | null; // null: Oracle no respondió (o ALMACEN=local)
  tipos: ({ tipo: Tipo } & Total)[];
  videos: { cantidad: number; bytes_medio: number; vencen_dias: number };
  dias: ({ dia: string } & Total)[];
  usuarios: { total: number; nuevos: number; filas: UsoUsuario[]; sin_cuenta_bytes: number };
}

export const leerAlmacenamiento = (refrescar = false) =>
  pedir<Informe>(`/api/admin/almacenamiento${refrescar ? "?refrescar=1" : ""}`);

export const NOMBRE_TIPO: Record<Tipo, [icono: string, nombre: string]> = {
  videos: ["🎬", "Videos"],
  fotos: ["🖼️", "Fotos"],
  fuentes: ["📎", "Fuentes subidas"],
  runs: ["📄", "Carruseles y textos"],
  aprendizaje: ["🧠", "Métricas y lecciones"],
  cuentas: ["👤", "Cuentas"],
  otros: ["📦", "Otros"],
};

export const numero = (n: number, decimales = 0) =>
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

export const TITULO_NIVEL: Record<Nivel, string> = {
  bien: "Hay margen",
  planear: "Andá planeando",
  escalar: "Es momento de escalar",
};

/** Hasta 70 % hay aire, desde 70 % conviene planearlo, desde 90 % es ahora. */
const nivelDe = (fraccion: number): Nivel => (fraccion >= 0.9 ? "escalar" : fraccion >= 0.7 ? "planear" : "bien");

export interface Capacidad {
  usado: number; // la plataforma + los otros proyectos del bucket: comparten el límite
  libre: number;
  fraccion: number; // 0..1 (tope 1, para la barra)
  nivel: Nivel;
  consejo: string;
}

export function capacidad(d: Informe): Capacidad {
  const usado = d.total.bytes + d.otros_proyectos.bytes;
  const real = d.limite_bytes > 0 ? usado / d.limite_bytes : 1;
  const libre = Math.max(0, d.limite_bytes - usado);
  const caben = d.videos.bytes_medio > 0 ? Math.floor(libre / d.videos.bytes_medio) : null;
  const espacio = caben === null ? "" : ` Entran unos ${numero(caben, 0)} videos más.`;
  const nivel = nivelDe(real);
  const consejo = {
    bien: "Hay lugar de sobra.",
    planear: "Pasaste el 70 %: decidí ahora si ampliás el plan o guardás los videos menos días.",
    escalar: "Queda poco lugar: ampliá el plan de OCI antes de sumar usuarios.",
  }[nivel];
  return { usado, libre, fraccion: Math.min(1, real), nivel, consejo: consejo + espacio };
}

/** Lo mismo para los pedidos: avisa por lo gastado o por cómo cerraría el mes, lo que sea peor. */
export function consumoPedidos(p: Pedidos): { fraccion: number; nivel: Nivel; consejo: string } {
  const real = p.limite > 0 ? p.mes / p.limite : 1;
  const nivel = nivelDe(p.limite > 0 ? Math.max(p.mes, p.proyeccion ?? 0) / p.limite : 1);
  const consejo =
    p.por_dia === null || p.proyeccion === null
      ? "Con una semana de uso vas a ver acá cómo cerraría el mes."
      : `Al ritmo de esta semana (${numero(p.por_dia)} por día), el mes cerraría en ${numero(p.proyeccion)}.`;
  return { fraccion: Math.min(1, real), nivel, consejo };
}

/** «21 dic», sin que la zona horaria corra el día. */
export function diaCorto(dia: string): string {
  return new Date(`${dia}T12:00:00Z`).toLocaleDateString("es-AR", { day: "numeric", month: "short", timeZone: "UTC" });
}

export const archivos = (n: number) => `${numero(n, 0)} ${n === 1 ? "archivo" : "archivos"}`;
