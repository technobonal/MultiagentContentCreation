/**
 * UF4 · «Personalizar»: todo lo opcional de la pieza en un solo lugar, plegado. La cabecera dice qué hay adentro y
 * cómo está puesto, así nadie tiene que abrirlo para saber qué va a salir.
 */
import type { ReactNode } from "react";

export function Personalizar({ incluye, resumen, children }: { incluye: string; resumen: string; children: ReactNode }) {
  return (
    <details className="personalizar">
      <summary>
        <span className="personalizar-titulo">Personalizar <span className="paso-opcional">(opcional)</span></span>
        <span className="personalizar-incluye">{incluye}</span>
        <span className="personalizar-resumen">Ahora: {resumen}</span>
      </summary>
      <div className="personalizar-cuerpo">{children}</div>
    </details>
  );
}
