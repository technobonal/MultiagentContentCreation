/**
 * ControlDibujo.tsx — Control del slide terminado, tanda 2: mientras el run espera la decisión, pinta cada slide a
 * tamaño real fuera de la vista (como la exportación), lo mide (`controlDibujo.ts`) y manda el control al servidor.
 * El servidor lo guarda como evento `control_dibujo` y el semáforo pone en rojo los slides con problemas.
 * Invisible: no ocupa lugar ni recibe clics. Solo manda un control nuevo cuando cambia lo medido.
 */
import { useEffect, useMemo, useRef } from "react";
import type { Estado, PayloadControlDibujo } from "../timeline/types.ts";
import { esperaAprobacion } from "./aprobacion.ts";
import { esperarFuentes, parsearPlantilla } from "./cargarPlantilla.ts";
import { medirProblemas, medirSlideDOM, type MedidaSlide } from "./controlDibujo.ts";
import { pintarLienzo } from "./pintarLienzo.ts";
import { eleccionDelRun, usePlantilla } from "./usePlantilla.ts";

/** Espera tras el último evento antes de medir (las fotos y las tipografías terminan de llegar). */
const ESPERA_MS = 1500;
const ESPERA_FOTOS_MS = 15_000;

async function fotosListas(raiz: HTMLElement, cancelado: () => boolean): Promise<boolean> {
  const limite = Date.now() + ESPERA_FOTOS_MS;
  while (!cancelado()) {
    const pedidas = Array.from(raiz.querySelectorAll("image[data-ref]"));
    if (pedidas.every((i) => i.getAttribute("data-cargada") === "true" || i.getAttribute("data-error") === "true")) return true;
    if (Date.now() > limite) return false;
    await new Promise((r) => setTimeout(r, 150));
  }
  return false;
}

export async function enviarControl(runId: string, control: PayloadControlDibujo, llamar: typeof fetch = fetch): Promise<boolean> {
  try {
    const r = await llamar(`/api/runs/${encodeURIComponent(runId)}/control_dibujo`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(control),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export function ControlDibujo({ estado, runId }: { estado: Estado; runId: string }) {
  if (!esperaAprobacion(estado)) return null;
  return <Medidor estado={estado} runId={runId} />;
}

function Medidor({ estado, runId }: { estado: Estado; runId: string }) {
  const raiz = useRef<HTMLDivElement | null>(null);
  const ultimo = useRef<string | null>(null);
  // Se vuelve a medir solo cuando cambia lo dibujado (no por cada evento, como el propio control).
  const vigente = useRef(estado);
  vigente.current = estado;
  const dibujo = estado.lienzo;
  const { svg } = usePlantilla(estado.plantilla?.plantilla_id, eleccionDelRun(estado.plantilla));
  const numeros = useMemo(() => {
    if (!svg) return [];
    const n = parsearPlantilla(svg).querySelectorAll("g.slide").length;
    return Array.from({ length: n }, (_, i) => i + 1);
  }, [svg]);

  useEffect(() => {
    const contenedor = raiz.current;
    if (!svg || !contenedor) return;
    let cancelado = false;
    const temporizador = setTimeout(() => {
      void (async () => {
        await esperarFuentes();
        if (cancelado) return;
        const estado = vigente.current;
        const pintados: { caja: HTMLElement; desbordes: Set<string> }[] = [];
        for (const caja of Array.from(contenedor.querySelectorAll<HTMLElement>(".control-dibujo-slide"))) {
          const clon = document.importNode(parsearPlantilla(svg), true);
          clon.setAttribute("width", "1080");
          clon.setAttribute("height", "1350");
          caja.replaceChildren(clon);
          const n = Number(caja.dataset.slide);
          const resultados = pintarLienzo(caja, { ...estado, slideActivo: n });
          const desbordes = new Set(resultados.filter((r) => r.slide === n && r.resultado?.estado === "desborda").map((r) => r.campo));
          pintados.push({ caja, desbordes });
        }
        if (!(await fotosListas(contenedor, () => cancelado)) || cancelado) return;
        const medidas: MedidaSlide[] = [];
        for (const { caja, desbordes } of pintados) {
          const n = Number(caja.dataset.slide);
          // Solo se miden los slides que tienen algo escrito.
          if (!estado.lienzo.textos[n]) continue;
          const slide = caja.querySelector<SVGGElement>(`g.slide#slide-${n}`);
          const medida = slide ? medirSlideDOM(slide, n, desbordes) : null;
          if (medida) medidas.push(medida);
        }
        if (medidas.length === 0) return;
        const control = medirProblemas(medidas);
        const clave = JSON.stringify(control);
        if (clave === ultimo.current) return;
        if (await enviarControl(runId, control)) ultimo.current = clave;
      })();
    }, ESPERA_MS);
    return () => {
      cancelado = true;
      clearTimeout(temporizador);
    };
  }, [svg, dibujo, runId]);

  return (
    <div ref={raiz} className="control-dibujo" aria-hidden="true">
      {numeros.map((n) => (
        <div key={n} className="control-dibujo-slide" data-slide={n} />
      ))}
    </div>
  );
}
