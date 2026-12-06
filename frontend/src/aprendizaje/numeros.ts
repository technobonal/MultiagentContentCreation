/**
 * Números clave de la pestaña Aprendizaje (plan M3.3), en lógica pura para probarlos sin React.
 *
 * Cada tarjeta dice el valor, qué es y de dónde sale (`ayuda`): un número sin explicación no enseña nada.
 */
import type { PuntoTendencia, Resumen } from "./api.ts";

/**
 * Qué parte del sistema mide cada tarjeta, para que la persona sepa dónde mirar si algo empeora:
 * el modelo (LLM metric), la búsqueda de fragmentos (retrieval metric), las dos, o la operación.
 */
export type Grupo = "llm" | "busqueda" | "mixta" | "operacion";

export const GRUPOS: Record<Grupo, { nombre: string; marca: string; ayuda: string }> = {
  llm: {
    nombre: "Modelo · LLM",
    marca: "◆",
    ayuda:
      "LLM metric: mide cómo escriben y juzgan los agentes con lo que recibieron. Se mejora con prompts, lecciones o el modelo.",
  },
  busqueda: {
    nombre: "Búsqueda · retrieval",
    marca: "●",
    ayuda:
      "Retrieval metric: mide si cada slide recibió el fragmento correcto de la fuente. Se mejora con el fragmentado y la búsqueda.",
  },
  mixta: {
    nombre: "Búsqueda + modelo",
    marca: "◐",
    ayuda: "Mezcla las dos: separa cuánto se debe a la búsqueda (retrieval) y cuánto al modelo (LLM).",
  },
  operacion: {
    nombre: "Operación",
    marca: "■",
    ayuda: "Volumen, tiempo y costo de los runs. No mide la calidad del texto.",
  },
};

export interface Tarjeta {
  id: string;
  grupo: Grupo;
  titulo: string;
  valor: string;
  detalle: string;
  ayuda: string;
  /** Serie run a run para la sparkline y la variación (ver graficos.ts); sin serie, la tarjeta es solo el número. */
  serie?: "errores" | "correccion" | "citas" | "tiempo";
  subirEsBueno?: boolean;
  /** Cómo se escribe la variación: en puntos porcentuales, en segundos o en unidades. */
  unidad?: "pp" | "s" | "";
  /** Tarjeta ancha (ocupa dos columnas): la que tiene más detalle. */
  ancha?: boolean;
}

/** Más de esta parte de las llamadas con el modelo de respaldo es un aviso: revisa un modelo más chico. */
export const RESPALDO_AVISO = 0.2;

export interface EstadoCupo {
  tono: "ok" | "aviso" | "peligro";
  icono: string;
  texto: string;
}

/**
 * ¿El último run medido usó el modelo principal o el de respaldo? ¿Groq cortó por el límite del día?
 * Es la señal de cuándo parar: con un corte diario, seguir haciendo runs solo empeora la revisión.
 */
export function estadoCupo(tendencia: readonly PuntoTendencia[]): EstadoCupo | null {
  const ultimo = [...tendencia].reverse().find((p) => typeof p.respaldo === "number" && (p.llamadas ?? 0) > 0);
  if (!ultimo) return null;
  const respaldo = ultimo.respaldo ?? 0;
  const llamadas = ultimo.llamadas ?? 0;
  const de = `${entero(respaldo)} de ${entero(llamadas)} llamadas`;
  if ((ultimo.cortes_diarios ?? 0) > 0)
    return { tono: "peligro", icono: "⛔", texto: `Groq cortó por el límite del día (${de} con respaldo): pará hasta mañana` };
  if (respaldo / llamadas > RESPALDO_AVISO)
    return { tono: "aviso", icono: "⚠", texto: `Modelo de respaldo en el último run: ${de}` };
  return { tono: "ok", icono: "✓", texto: `Modelo principal en el último run (respaldo: ${de})` };
}

/** La cifra que encabeza el tablero (una sola por vista): qué parte de lo afirmado está respaldado por la fuente. */
export function heroe(r: Resumen): { valor: string; detalle: string; ayuda: string } {
  return {
    valor: r.afirmaciones_totales > 0 ? porcentaje(r.afirmaciones_respaldadas / r.afirmaciones_totales) : SIN_DATO,
    detalle:
      r.afirmaciones_totales > 0
        ? `${entero(r.afirmaciones_respaldadas)} de ${entero(r.afirmaciones_totales)} afirmaciones con cita literal de la fuente`
        : "Todavía no hay afirmaciones factuales verificadas",
    ayuda: "El sello sumado de todos los runs: afirmaciones factuales con una cita literal que las respalda.",
  };
}

/** Variación escrita con signo y unidad («−2», «+5 pp», «−18 s»). */
export function textoVariacion(valor: number, unidad: Tarjeta["unidad"]): string {
  const signo = valor > 0 ? "+" : valor < 0 ? "−" : "±";
  const abs = Math.abs(valor);
  if (unidad === "pp") return `${signo}${Math.round(abs * 100)} pp`;
  if (unidad === "s") return `${signo}${Math.round(abs)} s`;
  return `${signo}${entero(Math.round(abs))}`;
}

/** Nombres para mostrar de los agentes (el backend usa los identificadores). */
export const NOMBRE_AGENTE: Record<string, string> = {
  estratega: "Estratega",
  redactor: "Redactor",
  director_arte: "Director de arte",
  revisor: "Revisor",
};

export function nombreAgente(id: string): string {
  return NOMBRE_AGENTE[id] ?? id;
}

const SIN_DATO = "—";

function entero(n: number): string {
  return n.toLocaleString("es-AR");
}

function porcentaje(fraccion: number | null): string {
  return fraccion === null ? SIN_DATO : `${Math.round(fraccion * 100)} %`;
}

function plural(n: number, uno: string, varios: string): string {
  return `${entero(n)} ${n === 1 ? uno : varios}`;
}

export function tarjetas(r: Resumen): Tarjeta[] {
  const d = r.decisiones;
  // Solo las partes con runs, con su plural: «1 rechazado», no «0 aprobados · 0 con excepción · 1 rechazados».
  const partes = [
    [d.aprobada ?? 0, "aprobado", "aprobados"],
    [d.excepcion ?? 0, "aprobado con excepción", "aprobados con excepción"],
    [d.rechazada ?? 0, "rechazado", "rechazados"],
    [d.sin_decision ?? 0, "sin decisión", "sin decisión"],
  ] as const;
  const conDecision = partes.slice(0, 3).some(([n]) => n > 0);
  const causas = r.citas_por_causa;
  const conCausa = (causas.recuperacion ?? 0) + (causas.llm ?? 0);
  const medidos = r.runs_medidos > 0;
  return [
    {
      id: "runs",
      grupo: "operacion",
      titulo: "Runs analizados",
      valor: entero(r.runs),
      detalle: conDecision
        ? partes
            .filter(([n]) => n > 0)
            .map(([n, uno, varios]) => plural(n, uno, varios))
            .join(" · ")
        : "Ninguno tuvo una decisión tuya todavía",
      ayuda: "Runs que terminaron y guardaron sus métricas, con los filtros aplicados.",
    },
    {
      id: "hallazgos",
      grupo: "llm",
      titulo: "Errores detectados",
      valor: entero(r.hallazgos),
      detalle: r.hallazgos > 0 ? `${plural(r.abiertos, "quedó abierto", "quedaron abiertos")}` : "El revisor no abrió ninguno",
      ayuda: "Problemas que abrió el revisor (fidelidad, contraste, longitud…). Abierto = el agente no lo pudo corregir.",
      serie: "errores",
      subirEsBueno: false,
      unidad: "",
    },
    {
      id: "correccion",
      grupo: "llm",
      titulo: "Corregidos solos",
      valor: porcentaje(r.tasa_correccion),
      detalle: r.hallazgos > 0 ? `${entero(r.corregidos)} de ${entero(r.hallazgos)} errores` : "Sin errores que corregir",
      ayuda: "Qué parte de los errores arreglaron los agentes en el ciclo de corrección, sin una persona.",
      serie: "correccion",
      subirEsBueno: true,
      unidad: "pp",
    },
    {
      id: "citas",
      grupo: "mixta",
      titulo: "Citas descartadas",
      valor: entero(r.citas_descartadas),
      detalle:
        conCausa > 0
          ? `${entero(causas.recuperacion ?? 0)} por la búsqueda · ${entero(causas.llm ?? 0)} del modelo`
          : r.citas_descartadas > 0
            ? "Causa no registrada (runs anteriores)"
            : "Todas las citas fueron literales",
      ayuda:
        "Frases que quedaron sin verificar porque la cita no era literal. «Por la búsqueda» = estaba en otra parte de la " +
        "fuente; «del modelo» = no estaba en ninguna parte.",
      serie: "citas",
      subirEsBueno: false,
      unidad: "",
    },
    {
      id: "tiempo",
      grupo: "operacion",
      titulo: "Tiempo hasta aprobar",
      valor: medidos && r.seg_promedio_hasta_aprobacion !== null ? `${Math.round(r.seg_promedio_hasta_aprobacion)} s` : SIN_DATO,
      detalle: medidos
        ? `~${entero(Math.round(r.tokens_promedio ?? 0))} tokens · ${Math.round(r.espera_cupo_promedio_seg ?? 0)} s de espera de cupo`
        : "Sin medir todavía (llega con los próximos runs)",
      ayuda: "Promedio por run del trabajo de los agentes, sin contar lo que tarda la persona en decidir.",
      serie: "tiempo",
      subirEsBueno: false,
      unidad: "s",
      ancha: true,
    },
  ];
}
