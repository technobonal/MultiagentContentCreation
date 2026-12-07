/**
 * imprimir.ts — Un solo camino para imprimir (M4): marca en <body> QUÉ se imprime y abre el diálogo del navegador.
 * El CSS de impresión mira esa marca, así el reporte de un run y el tablero de Calidad no se pisan
 * (y Ctrl+P sin botón imprime la página tal cual).
 */
export type QueImprimir = "reporte" | "calidad";

const CLASES: Record<QueImprimir, string> = { reporte: "imprimiendo-reporte", calidad: "imprimiendo-calidad" };

export function imprimir(que: QueImprimir, ventana: Window = window): void {
  const cuerpo = ventana.document.body;
  const clase = CLASES[que];
  cuerpo.classList.add(clase);
  // afterprint llega al cerrar el diálogo (imprimiendo o cancelando); el diálogo bloquea, así que se registra antes.
  ventana.addEventListener("afterprint", () => cuerpo.classList.remove(clase), { once: true });
  ventana.print();
}
