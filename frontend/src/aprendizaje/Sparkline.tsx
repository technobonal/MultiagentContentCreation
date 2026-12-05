/**
 * Sparkline de una serie run a run: línea gris de contexto y el último run en el acento (punto con anillo).
 * Decorativa para lectores de pantalla (el número y la variación ya están en texto al lado).
 */
import { puntosSparkline } from "./graficos.ts";
import type { Serie } from "./graficos.ts";

export function Sparkline({ serie, ancho = 120, alto = 32 }: { serie: Serie; ancho?: number; alto?: number }) {
  const puntos = puntosSparkline(serie, ancho, alto, 5);
  if (puntos.length === 0) return null;
  const ultimo = puntos[puntos.length - 1]!;
  return (
    <svg className="sparkline" width={ancho} height={alto} viewBox={`0 0 ${ancho} ${alto}`} aria-hidden="true">
      <polyline className="sparkline-linea" points={puntos.map((p) => `${p.x},${p.y}`).join(" ")} />
      <circle className="sparkline-ultimo" cx={ultimo.x} cy={ultimo.y} r={4} />
    </svg>
  );
}
