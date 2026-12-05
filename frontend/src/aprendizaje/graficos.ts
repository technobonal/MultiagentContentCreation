/**
 * Datos y geometría de los gráficos de «Métricas de calidad», en lógica pura (se prueban sin React ni DOM).
 *
 * Paleta validada con el validador de dataviz sobre la superficie oscura #141726 (banda de luminosidad, croma,
 * separación para daltonismo y contraste): violeta, cian y magenta en ese orden fijo. Ver `style.css`.
 */
import type { Aprendizaje, FilaAgente, Hallazgo, PuntoTendencia, Resumen } from "./api.ts";
import { nombreAgente } from "./numeros.ts";

/** Serie de un número por run, en orden de fecha; null = ese run no lo midió (se salta, no se dibuja como 0). */
export type Serie = (number | null)[];

export function serie(tendencia: PuntoTendencia[], valor: (p: PuntoTendencia) => number | null): Serie {
  return tendencia.map(valor);
}

export const SERIES = {
  respaldo: (p: PuntoTendencia) =>
    p.afirmaciones_totales > 0 ? p.afirmaciones_respaldadas / p.afirmaciones_totales : null,
  errores: (p: PuntoTendencia) => p.hallazgos,
  correccion: (p: PuntoTendencia) => (p.hallazgos > 0 ? (p.hallazgos - p.abiertos) / p.hallazgos : null),
  citas: (p: PuntoTendencia) => p.citas_descartadas,
  tiempo: (p: PuntoTendencia) => p.hasta_aprobacion_seg,
};

/** Variación del último run contra el anterior que tenga dato. `mejor` dice si el cambio es bueno. */
export interface Variacion {
  valor: number; // signo incluido (último − anterior)
  mejor: boolean | null; // null = sin cambio
}

export function variacion(s: Serie, subirEsBueno: boolean): Variacion | null {
  const con = s.filter((v): v is number => v !== null);
  if (con.length < 2) return null;
  const valor = con[con.length - 1]! - con[con.length - 2]!;
  return { valor, mejor: valor === 0 ? null : valor > 0 === subirEsBueno };
}

/** Puntos de una sparkline en un lienzo de ancho×alto; los runs sin dato no aportan punto. */
export function puntosSparkline(s: Serie, ancho: number, alto: number, margen = 3): { x: number; y: number }[] {
  const con = s.map((v, i) => ({ v, i })).filter((p): p is { v: number; i: number } => p.v !== null);
  if (con.length < 2) return [];
  const min = Math.min(...con.map((p) => p.v));
  const max = Math.max(...con.map((p) => p.v));
  const rango = max - min || 1; // serie plana: línea al medio
  const paso = (ancho - margen * 2) / Math.max(s.length - 1, 1);
  return con.map((p) => ({
    x: margen + p.i * paso,
    y: max === min ? alto / 2 : margen + (1 - (p.v - min) / rango) * (alto - margen * 2),
  }));
}

/** Fila de «Errores por agente»: barras proporcionales al agente con más errores (la escala es común). */
export interface FilaBarra {
  agente: string;
  nombre: string;
  corregidos: number;
  abiertos: number;
  total: number;
  rechazos: number;
  anchoCorregidos: number; // 0..1 del ancho disponible
  anchoAbiertos: number;
  dimensionPrincipal: string | null; // en qué tipo de error se equivoca más
}

export function filasAgentes(filas: FilaAgente[]): FilaBarra[] {
  const max = Math.max(1, ...filas.map((f) => f.hallazgos));
  return filas.map((f) => {
    const principal = Object.entries(f.por_dimension).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
    return {
      agente: f.agente,
      nombre: nombreAgente(f.agente),
      corregidos: f.corregidos,
      abiertos: f.abiertos,
      total: f.hallazgos,
      rechazos: f.rechazos,
      anchoCorregidos: f.corregidos / max,
      anchoAbiertos: f.abiertos / max,
      dimensionPrincipal: principal ? principal[0] : null,
    };
  });
}

/** Nombres legibles de las dimensiones de la rúbrica del revisor. */
const DIMENSION: Record<string, string> = {
  fidelidad: "fidelidad a la fuente",
  especificaciones_red: "especificaciones de la red",
  atribucion_licencia: "atribución y licencia",
  claridad: "claridad",
  gancho: "gancho",
  gancho_slide2: "gancho del slide 2",
  valor_guardable: "valor guardable",
  estructura: "estructura",
  contraste: "contraste",
  desbordes: "desbordes",
  zona_segura: "zona segura",
  idioma: "idioma",
  longitud: "longitud",
  marca: "marca",
  variedad: "variedad",
};

export function nombreDimension(id: string): string {
  return DIMENSION[id] ?? id.replaceAll("_", " ");
}

/** Partes de «Citas por causa» (barra segmentada); las que valen 0 no se dibujan. */
export interface Parte {
  id: string;
  nombre: string;
  valor: number;
  fraccion: number;
  serie: 1 | 2 | 3; // ranura fija de la paleta: el color sigue a la causa, nunca a su rango
}

export function partesCitas(r: Resumen): Parte[] {
  const c = r.citas_por_causa;
  const crudas = [
    { id: "recuperacion", nombre: "La búsqueda no le dio el fragmento", valor: c.recuperacion ?? 0, serie: 1 as const },
    { id: "llm", nombre: "El modelo citó algo que no está", valor: c.llm ?? 0, serie: 2 as const },
    { id: "otra", nombre: "Sin veredicto válido", valor: c.otra ?? 0, serie: 3 as const },
  ];
  const total = crudas.reduce((s, p) => s + p.valor, 0);
  return total === 0 ? [] : crudas.filter((p) => p.valor > 0).map((p) => ({ ...p, fraccion: p.valor / total }));
}

/** Geometría del gráfico de línea de la tendencia: puntos, eje Y con números redondos y etiquetas cortas de X. */
export interface Linea {
  puntos: { x: number; y: number; valor: number; indice: number }[];
  marcas: { y: number; valor: number }[];
  base: number; // y de la línea de base (valor 0)
}

function techo(max: number): number {
  if (max <= 4) return 4;
  const paso = 10 ** Math.floor(Math.log10(max));
  return Math.ceil(max / paso) * paso;
}

export function lineaTendencia(
  s: Serie, ancho: number, alto: number, m = { izq: 32, der: 12, arr: 12, aba: 24 },
): Linea {
  const valores = s.filter((v): v is number => v !== null);
  const tope = techo(Math.max(0, ...valores));
  const y = (v: number) => m.arr + (1 - v / tope) * (alto - m.arr - m.aba);
  const paso = s.length > 1 ? (ancho - m.izq - m.der) / (s.length - 1) : 0;
  const x = (i: number) => (s.length > 1 ? m.izq + i * paso : (m.izq + ancho - m.der) / 2);
  return {
    puntos: s.flatMap((v, i) => (v === null ? [] : [{ x: x(i), y: y(v), valor: v, indice: i }])),
    marcas: [0, tope / 2, tope].map((v) => ({ y: y(v), valor: v })),
    base: y(0),
  };
}

/** Fecha corta para el eje X («5 dic»). */
export function fechaCorta(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso.slice(0, 10) : d.toLocaleDateString("es-AR", { day: "numeric", month: "short" });
}

export function hayTendencia(d: Aprendizaje): boolean {
  return d.tendencia.length >= 2;
}

/** Qué errores mira la persona en «Detalle de errores»: de un agente, y opcionalmente de un tipo. */
export interface Seleccion {
  agente: string;
  dimension?: string;
}

/** Hallazgos de la selección (o todos), los abiertos primero y del más nuevo al más viejo. */
export function filtrarHallazgos(hallazgos: Hallazgo[], sel: Seleccion | null): Hallazgo[] {
  const elegidos = sel
    ? hallazgos.filter((h) => h.responsable === sel.agente && (!sel.dimension || h.dimension === sel.dimension))
    : [...hallazgos];
  return elegidos.sort(
    (a, b) => Number(b.estado === "abierto") - Number(a.estado === "abierto") || b.fecha.localeCompare(a.fecha),
  );
}
