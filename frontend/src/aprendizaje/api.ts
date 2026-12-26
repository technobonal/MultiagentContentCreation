/**
 * Cliente de `GET /api/aprendizaje` (plan M3.1): tipos de la respuesta y pedido con filtros.
 *
 * Los números los calcula el backend por código a partir de las métricas guardadas de cada run; aquí solo se
 * piden y se validan por encima. Nunca lanza: devuelve el error con un texto apto para mostrar.
 */

export interface Filtros {
  fuente?: string;
  plantilla?: string;
  agente?: string;
  desde?: string; // AAAA-MM-DD
  hasta?: string; // AAAA-MM-DD
}

export interface Resumen {
  runs: number;
  hallazgos: number;
  corregidos: number;
  abiertos: number;
  tasa_correccion: number | null;
  citas_descartadas: number;
  citas_por_causa: Record<string, number>; // recuperacion | llm | otra
  afirmaciones_respaldadas: number;
  afirmaciones_totales: number;
  decisiones: Record<string, number>; // aprobada | excepcion | rechazada | sin_decision
  estados_finales: Record<string, number>;
  runs_medidos: number;
  tokens_promedio: number | null;
  seg_promedio_hasta_aprobacion: number | null;
  espera_cupo_promedio_seg: number | null;
}

export interface FilaAgente {
  agente: string;
  hallazgos: number;
  abiertos: number;
  corregidos: number;
  rechazos: number;
  por_dimension: Record<string, number>;
  por_gravedad: Record<string, number>;
}

export interface ErrorRepetido {
  agente: string;
  dimension: string;
  runs: number;
  veces: number;
  abiertos: number;
  primer_run: string;
  ultimo_run: string;
  ejemplos: string[];
}

export interface Etapa {
  seg: number;
  tokens: number;
  tokens_cache?: number; // de Groq; falta en runs guardados antes de medirlo
  tokens_primera?: number; // solo «revisor»: la primera revisión (lo demás es costo de corregir)
  llamadas: number;
  espera_cupo_seg: number;
}

export interface PuntoTendencia {
  run_id: string;
  fecha: string;
  fuente: string;
  plantilla_id: string;
  estado_final: string;
  decision: string;
  hallazgos: number;
  abiertos: number;
  citas_descartadas: number;
  citas_por_causa: Record<string, number>;
  afirmaciones_respaldadas: number;
  afirmaciones_totales: number;
  tokens: number | null;
  hasta_aprobacion_seg: number | null;
  espera_cupo_seg: number | null;
  // Uso del cupo de Groq (null en runs guardados antes de medirlo).
  llamadas?: number | null;
  respaldo?: number | null;
  cortes_diarios?: number | null;
  etapas: Record<string, Etapa>;
}

export interface Hallazgo {
  run_id: string;
  fecha: string;
  fuente: string;
  plantilla_id: string;
  slide: number | null;
  responsable: string;
  dimension: string;
  gravedad: string;
  explicacion: string;
  estado: string; // corregido | abierto
  intentos: number;
}

export interface Leccion {
  agente: string;
  texto: string;
  origen: string;
  fecha: string;
  estado: string; // candidata | aprobada | descartada
  evidencia?: string; // M3.6: de dónde sale (veces, runs, un ejemplo); no viaja al prompt
}

export interface Aprendizaje {
  filtros: {
    aplicados: Filtros;
    disponibles: { fuentes: string[]; plantillas: string[]; agentes: string[]; desde: string | null; hasta: string | null };
  };
  resumen: Resumen;
  por_agente: FilaAgente[];
  repetidos: ErrorRepetido[];
  tendencia: PuntoTendencia[];
  hallazgos: Hallazgo[];
  lecciones: { tope_por_agente: number; pendientes: Leccion[]; aprobadas: Leccion[]; descartadas: Leccion[] };
}

export type Resultado = { ok: true; datos: Aprendizaje } | { ok: false; error: string };

/** Query string de los filtros con valor (los vacíos no viajan: el backend los toma como «todos»). */
export function filtrosAQuery(filtros: Filtros): string {
  const params = new URLSearchParams();
  for (const clave of ["fuente", "plantilla", "agente", "desde", "hasta"] as const) {
    const valor = filtros[clave]?.trim();
    if (valor) params.set(clave, valor);
  }
  const query = params.toString();
  return query ? `?${query}` : "";
}

function esAprendizaje(json: unknown): json is Aprendizaje {
  const d = json as Partial<Aprendizaje> | null;
  return (
    typeof d?.resumen?.runs === "number" &&
    Array.isArray(d.por_agente) &&
    Array.isArray(d.repetidos) &&
    Array.isArray(d.tendencia) &&
    Array.isArray(d.hallazgos) &&
    Array.isArray(d.lecciones?.pendientes) &&
    Array.isArray(d.filtros?.disponibles?.fuentes)
  );
}

/** Pide el agregado con esos filtros. Un 422 trae los motivos del backend; cualquier otra falla, un texto claro. */
export async function pedirAprendizaje(filtros: Filtros = {}, llamar: typeof fetch = fetch): Promise<Resultado> {
  let respuesta: Response;
  try {
    respuesta = await llamar(`/api/aprendizaje${filtrosAQuery(filtros)}`);
  } catch {
    return { ok: false, error: "No hay conexión con Fidalia. Revisa tu internet y vuelve a intentar." };
  }
  let json: unknown = null;
  try {
    json = await respuesta.json();
  } catch {
    json = null;
  }
  if (respuesta.status === 422) {
    const motivos = (json as { motivos?: unknown } | null)?.motivos;
    const texto = Array.isArray(motivos) ? motivos.filter((m) => typeof m === "string").join(" ") : "";
    return { ok: false, error: texto || "Algún filtro no es válido." };
  }
  if (!respuesta.ok) return { ok: false, error: `El servidor respondió ${respuesta.status}.` };
  if (!esAprendizaje(json)) return { ok: false, error: "La respuesta del servidor no tiene el formato esperado." };
  return { ok: true, datos: json };
}

/** Decisión sobre una lección (M3.6b): aprobar (viaja al prompt), descartar o revocar (vuelve a «candidata»). */
export type DecisionLeccion = "aprobada" | "descartada" | "candidata";

/** POST /api/lecciones/decidir. Un 409 (tope de aprobadas) o 422 traen el motivo del backend. */
export async function decidirLeccion(
  leccion: Leccion,
  estado: DecisionLeccion,
  llamar: typeof fetch = fetch,
): Promise<{ ok: true } | { ok: false; error: string }> {
  let respuesta: Response;
  try {
    respuesta = await llamar("/api/lecciones/decidir", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...leccion, estado }),
    });
  } catch {
    return { ok: false, error: "No se pudo conectar con el servidor." };
  }
  if (respuesta.ok) return { ok: true };
  let motivos: unknown = null;
  try {
    motivos = ((await respuesta.json()) as { motivos?: unknown } | null)?.motivos;
  } catch {
    motivos = null;
  }
  const texto = Array.isArray(motivos) ? motivos.filter((m) => typeof m === "string").join(" ") : "";
  return { ok: false, error: texto || `El servidor respondió ${respuesta.status}.` };
}
