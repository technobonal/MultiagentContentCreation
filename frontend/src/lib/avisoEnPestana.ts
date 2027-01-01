/**
 * avisoEnPestana.ts — UF3 · Si la persona se fue a otra pestaña, el título de esta le avisa que su pieza está lista.
 * Vuelve al de siempre apenas la mira. Sin permisos ni sonidos.
 */
export function avisarEnPestana(texto: string, doc: Document = document): () => void {
  if (!doc.hidden) return () => undefined;
  const antes = doc.title;
  doc.title = `● ${texto}`;
  const soltar = () => {
    doc.title = antes;
    doc.removeEventListener("visibilitychange", alVolver);
  };
  const alVolver = () => {
    if (!doc.hidden) soltar();
  };
  doc.addEventListener("visibilitychange", alVolver);
  return soltar;
}
