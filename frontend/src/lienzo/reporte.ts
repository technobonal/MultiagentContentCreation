/**
 * reporte.ts — Datos del reporte imprimible de un run (M4). Lógica pura, sin React.
 * Todo sale de los eventos ya recibidos: el estado final y el sello los calculó el servidor; acá solo se ordenan
 * para que una persona pueda archivar o mostrar qué se publicó y contra qué fuente se verificó.
 */
import type { Estado, Gravedad, Veredicto } from "../timeline/types.ts";
import { unirCampos } from "./moldes.ts";
import { localizarAfirmacion, VEREDICTOS } from "./revisor.ts";

const ESTADOS: Readonly<Record<string, string>> = {
  aprobada: "Aprobada",
  aprobada_con_advertencias: "Aprobada con advertencias",
  aprobada_sin_visto_bueno: "Aprobada sin arreglar",
  requiere_humano: "Requiere revisión humana",
  rechazada: "Rechazada",
  sin_fuente_verificada: "Sin documento para comparar",
};

const CAMPOS = [
  "titulo", "subtitulo", "cuerpo", "texto_a", "texto_b", "punto_1", "punto_2", "punto_3", "punto_4", "cta",
] as const;

export interface AfirmacionReporte {
  readonly afirmacion: string;
  readonly veredicto: string;
  readonly ok: boolean;
  readonly cita: string | null;
}

export interface SlideReporte {
  readonly slide: number;
  readonly textos: readonly string[];
  readonly afirmaciones: readonly AfirmacionReporte[];
  /** La persona cambió su texto después de aprobar: nadie lo volvió a comprobar. */
  readonly corregido: boolean;
}

export interface HallazgoReporte {
  readonly slide: number | null;
  readonly gravedad: Gravedad;
  readonly abierto: boolean;
  readonly explicacion: string;
}

export interface Reporte {
  readonly runId: string;
  readonly estado: string;
  readonly sello: string;
  readonly fuente: string;
  readonly idioma: string;
  readonly decision: string | null;
  readonly slides: readonly SlideReporte[];
  readonly hallazgos: readonly HallazgoReporte[];
}

const RESPALDADOS: ReadonlySet<Veredicto> = new Set(["respaldada", "no_aplica"]);

function decisionLegible(estado: Estado): string | null {
  const d = estado.decision;
  if (!d) return null;
  if (d.rechazo) return `Rechazada: ${d.rechazo.motivo}`;
  const partes = [d.excepcion ? `Aprobada sin arreglar: ${d.excepcion.motivo}` : "Aprobada por una persona"];
  if (d.comentario) partes.push(`Comentario: ${d.comentario}`);
  return partes.join(" · ");
}

/** null mientras el run no terminó: el reporte es de lo que quedó, no de un borrador. */
export function armarReporte(estado: Estado): Reporte | null {
  const { final, run } = estado;
  if (!final || !run || !estado.runId) return null;
  const numeros = Object.keys(estado.lienzo.textos).map(Number).sort((a, b) => a - b);
  // Con el historial: cada ronda de re-revisión reusa los ids (a1, a2…), así que `actual` solo guarda la última.
  const ledger = Object.values(estado.ledger).flatMap((r) => r.historial);
  const slides = numeros.map((n) => {
    const campos = unirCampos(estado.lienzo.textos[n]); // como los juzgó el revisor: «15 minutos por reunión»
    const textos = CAMPOS.map((c) => campos[c]).filter((t): t is string => typeof t === "string" && t.trim() !== "");
    const publicado = textos.join("\n");
    // Solo lo que sigue en el texto publicado: una afirmación de un texto ya corregido no es parte del carrusel.
    const vigentes = new Map(
      ledger
        .filter((e) => e.slide === n && localizarAfirmacion(publicado, e.afirmacion) !== null)
        .sort((a, b) => a.seq - b.seq)
        // La misma afirmación re-verificada (aunque cambie el punto final o las mayúsculas): queda el último veredicto.
        .map((e) => [e.afirmacion.trim().replace(/[.!?…]+$/u, "").toLowerCase(), e] as const),
    );
    return {
      slide: n,
      textos,
      corregido: estado.corregidos?.includes(n) ?? false,
      afirmaciones: [...vigentes.values()]
        .map((e) => ({
          afirmacion: e.afirmacion,
          veredicto: VEREDICTOS[e.veredicto].es,
          ok: RESPALDADOS.has(e.veredicto),
          cita: e.cita?.fragmento ?? null,
        })),
    };
  }).filter((s) => s.textos.length > 0 || s.afirmaciones.length > 0); // el slide de cierre solo trae campos calculados
  const { afirmaciones_respaldadas: r, afirmaciones_totales: t } = final.sello;
  return {
    runId: estado.runId,
    estado: ESTADOS[final.estado_final] ?? final.estado_final,
    sello: `${r} de ${t} afirmaciones respaldadas por la fuente`,
    fuente: `${run.fuente.atribucion} (${run.fuente.licencia})`,
    idioma: run.idioma_salida,
    decision: decisionLegible(estado),
    slides,
    hallazgos: Object.values(estado.hallazgos)
      .sort((a, b) => a.abiertoEnSeq - b.abiertoEnSeq)
      .map((h) => ({ slide: h.slide, gravedad: h.gravedad, abierto: h.estado === "abierto", explicacion: h.explicacion })),
  };
}
