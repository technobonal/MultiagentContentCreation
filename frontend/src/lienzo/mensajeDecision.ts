/**
 * mensajeDecision.ts — UX1 · Lo que la persona lee al decidir: UN mensaje que dice cómo quedó la pieza y qué hacer.
 * Antes convivían «Sello 9/9» y «Sin visto bueno», que juntos se contradecían. Solo traduce el informe del servidor a
 * palabras de todos los días: el color y los motivos los sigue calculando `semaforo.py`.
 */
import { campoQueFalta, nombreDeCampoVisible, type Informe } from "./aprobacion.ts";

/** Lo que un póster necesita y el documento no trae. */
const FALTAS: Readonly<Record<string, string>> = {
  cuando: "Tu documento no dice la fecha.",
  donde: "Tu documento no dice el lugar.",
};

export interface Pendiente {
  readonly slide: number;
  readonly porque: string;
  /** Cuántos motivos más tiene ese slide (se ven al abrirlo). */
  readonly otros: number;
}

export interface MensajeDecision {
  readonly listo: boolean;
  readonly titulo: string;
  readonly detalle: string;
  readonly pendientes: readonly Pendiente[];
}

/** El motivo que escribe `semaforo.py`, sin sus términos internos. Uno desconocido sale tal cual. */
export function motivoClaro(motivo: string): string {
  const sinCita = /^No verificada \([^)]*\): (.+)$/s.exec(motivo);
  if (sinCita?.[1]) return `No está en tu documento: ${sinCita[1]}`;
  if (motivo.startsWith("Su texto actual no tiene ningún veredicto")) return "Este texto todavía no se comparó con tu documento.";
  const asesor = /^Alerta del asesor: (.+?) \(sugiere [^)]*\)$/s.exec(motivo);
  if (asesor?.[1]) return asesor[1];
  const falta = campoQueFalta(motivo.replace(/^Hallazgo [^:]*: /, ""));
  if (falta) return FALTAS[falta] ?? `Falta un texto: ${nombreDeCampoVisible(falta).toLowerCase()}.`;
  const conEtiqueta = /^(?:Hallazgo [^:]*|Dibujo \([^)]*\)|Alerta del crítico visual \([^)]*\)): (.+)$/s.exec(motivo);
  return conEtiqueta?.[1] ?? motivo;
}

export function mensajeDecision(
  informe: Informe,
  sello: { readonly afirmaciones_respaldadas: number; readonly afirmaciones_totales: number },
): MensajeDecision {
  const { afirmaciones_respaldadas: si, afirmaciones_totales: total } = sello;
  const pendientes = informe.slides
    .filter((s) => s.color === "rojo")
    .map((s) => ({ slide: s.slide, porque: motivoClaro(s.motivos[0] ?? "Necesita una revisión."), otros: Math.max(0, s.motivos.length - 1) }));
  if (informe.visto_bueno) {
    const detalle = informe.nada_que_verificar
      ? "No tiene fechas, lugares, ofertas ni cifras que comparar con tu documento."
      : total === 0 ? "Pasó todos los controles." : si === total
        ? total === 1 ? "Su único dato tiene respaldo en tu documento." : `Sus ${total} datos tienen respaldo en tu documento.`
        : `${si} de ${total} datos tienen respaldo en tu documento.`;
    return { listo: true, titulo: "Listo para publicar", detalle, pendientes };
  }
  const n = pendientes.length;
  if (n === 0) return { listo: false, titulo: "Falta una comprobación", detalle: informe.generales.join(" "), pendientes };
  return {
    listo: false,
    titulo: n === 1 ? "Te falta 1 arreglo" : `Te faltan ${n} arreglos`,
    detalle: informe.generales.join(" "),
    pendientes,
  };
}

/** «Tienes hasta mañana a las 18:30 para decidir.»; null si el servidor no puso un plazo o la fecha no se entiende. */
export function textoPlazo(hasta: string | null | undefined, ahora: Date = new Date()): string | null {
  const fecha = hasta ? new Date(hasta) : null;
  if (fecha === null || Number.isNaN(fecha.getTime())) return null;
  const hora = `${fecha.getHours()}:${String(fecha.getMinutes()).padStart(2, "0")}`;
  const dia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const dias = Math.round((dia(fecha) - dia(ahora)) / 86_400_000);
  const cuando = dias <= 0 ? "hoy" : dias === 1 ? "mañana" : `el ${fecha.getDate()}/${fecha.getMonth() + 1}`;
  return `Puedes cerrar y volver: tienes hasta ${cuando} a las ${hora} para decidir.`;
}
