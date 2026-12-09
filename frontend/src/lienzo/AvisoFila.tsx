/**
 * SD3a · Aviso «estás N.º en la fila»: mientras el run todavía no emitió ningún evento, pregunta cada 3 s su lugar
 * en la cola del servidor. Se apaga solo en cuanto llega el primer evento (el run arrancó).
 */
import { useEffect, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { textoFila } from "./espera.ts";

const CADA_MS = 3000;

export function AvisoFila({ estado, runId }: { estado: Estado; runId: string | null }) {
  const esperando = runId !== null && estado.ultimoSeq === 0 && estado.final === null;
  const [posicion, setPosicion] = useState<number | null>(null);

  useEffect(() => {
    setPosicion(null);
    if (!esperando || !runId) return;
    let vivo = true;
    const preguntar = async () => {
      try {
        const r = await fetch(`/api/runs/${encodeURIComponent(runId)}/cola`);
        if (r.ok && vivo) setPosicion((await r.json()).posicion ?? null);
      } catch {
        /* sin conexión: el aviso de conexión del lienzo ya lo dice */
      }
    };
    void preguntar();
    const id = setInterval(() => void preguntar(), CADA_MS);
    return () => {
      vivo = false;
      clearInterval(id);
    };
  }, [esperando, runId]);

  const texto = esperando ? textoFila(posicion) : null;
  if (texto === null) return null;
  return (
    <p className="aviso-fila" role="status">
      <span className="aviso-fila-numero" aria-hidden="true">
        {posicion}
      </span>
      {texto}
    </p>
  );
}
