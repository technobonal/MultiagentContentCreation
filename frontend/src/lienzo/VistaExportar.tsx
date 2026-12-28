/**
 * VistaExportar.tsx — P1 · Los slides finales de un run a tamaño real (1080×1350), sin interfaz, para exportarlos.
 *
 * La abre el backend en un Chromium sin ventana (`app/render/exportar.py`, dirección `#/exportar/<run_id>`) y saca una
 * captura de cada `.slide-export`: así el PNG es idéntico al lienzo (mismo pintado, tipografías y fotos). Pinta los
 * textos FINALES (sin borradores) y, cuando todo cargó, marca `<html data-export="listo">` (o `"error"` con el motivo
 * en `data-export-error`): el backend espera esa marca. Sin animaciones (clase `modo-exportar`).
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { conAjustes, estadoConAjustes, leerAjustes, type AjustesRun } from "./ajustesRun.ts";
import { crearFuenteEnVivo, type FuenteEnVivo } from "../timeline/fuenteEnVivo.ts";
import type { Estado } from "../timeline/types.ts";
import { esperarFuentes, parsearPlantilla } from "./cargarPlantilla.ts";
import { medirProblemas, medirSlideDOM, type MedidaSlide } from "./controlDibujo.ts";
import { pintarLienzo } from "./pintarLienzo.ts";
import { useEnVivo } from "./useEnVivo.ts";
import { eleccionDelRun, usePlantilla } from "./usePlantilla.ts";
import { useReproductor } from "./useReproductor.ts";

const ESPERA_IMAGENES_MS = 20_000;

function marcar(estado: "listo" | "error", motivo = ""): void {
  document.documentElement.dataset.export = estado;
  if (motivo) document.documentElement.dataset.exportError = motivo;
}

/** Espera a que cada foto pedida cargue (o falle). Devuelve el motivo si alguna no se pudo dibujar. */
async function esperarImagenes(raiz: HTMLElement): Promise<string | null> {
  const limite = Date.now() + ESPERA_IMAGENES_MS;
  for (;;) {
    const pedidas = Array.from(raiz.querySelectorAll("image[data-ref]"));
    if (pedidas.some((i) => i.getAttribute("data-error") === "true")) return "Una foto del carrusel no se pudo cargar.";
    if (pedidas.every((i) => i.getAttribute("data-cargada") === "true")) return null;
    if (Date.now() > limite) return "Las fotos del carrusel tardaron demasiado en cargar.";
    await new Promise((r) => setTimeout(r, 100));
  }
}

export function VistaExportar({ runId }: { runId: string }) {
  const [fuente] = useState<FuenteEnVivo>(() => crearFuenteEnVivo(`/api/runs/${encodeURIComponent(runId)}/eventos`));
  useEffect(() => () => fuente.destruir(), [fuente]);
  useEffect(() => {
    document.documentElement.classList.add("modo-exportar");
    return () => document.documentElement.classList.remove("modo-exportar");
  }, []);

  const vivo = useEnVivo(fuente);
  const { estado } = useReproductor(fuente);
  // Los retoques hechos con el carrusel ya aprobado (efecto de las letras): se descarga igual a como se ve.
  const [ajustes, setAjustes] = useState<AjustesRun | null>(null);
  useEffect(() => {
    leerAjustes(runId).then(setAjustes, () => marcar("error", "No se pudieron leer los cambios que hiciste en la pieza."));
  }, [runId]);
  const { svg, error } = usePlantilla(
    estado.plantilla?.plantilla_id,
    conAjustes(eleccionDelRun(estado.plantilla), ajustes),
  );

  // Se exporta solo un run terminado (todos sus eventos aplicados). Con `?revision=1` (F4 tanda 3) el crítico visual
  // fotografía un run que espera la decisión: alcanza con que se haya pedido la aprobación.
  const revision = new URLSearchParams(window.location.search).has("revision");
  const terminado = revision ? estado.revision !== null : estado.final !== null && vivo.conexion === "cerrada";
  useEffect(() => {
    if (vivo.conexion === "error") marcar("error", vivo.mensaje ?? "Se cortó la conexión con el servidor.");
    else if (error) marcar("error", `No se pudo cargar el diseño: ${error}`);
  }, [vivo.conexion, vivo.mensaje, error]);

  // Memorizado: un objeto nuevo en cada render volvería a pintar y fotografiar los slides sin fin.
  const estadoFinal = useMemo(() => estadoConAjustes(estado, ajustes), [estado, ajustes]);

  if (!terminado || !svg || ajustes === null) return <p>Preparando la exportación…</p>;
  return <Slides svg={svg} estado={estadoFinal} />;
}

function Slides({ svg, estado }: { svg: string; estado: Estado }) {
  const raiz = useRef<HTMLDivElement | null>(null);
  const numeros = useMemo(() => {
    const n = parsearPlantilla(svg).querySelectorAll("g.slide").length;
    return Array.from({ length: n }, (_, i) => i + 1);
  }, [svg]);

  useLayoutEffect(() => {
    const contenedor = raiz.current;
    if (!contenedor) return;
    let cancelado = false;
    void (async () => {
      await esperarFuentes();
      if (cancelado) return;
      const desbordes = new Map<number, Set<string>>();
      for (const caja of Array.from(contenedor.querySelectorAll<HTMLElement>(".slide-export"))) {
        const clon = document.importNode(parsearPlantilla(svg), true);
        clon.setAttribute("width", "1080");
        clon.setAttribute("height", "1350");
        caja.replaceChildren(clon);
        const n = Number(caja.dataset.slide);
        const resultados = pintarLienzo(caja, { ...estado, slideActivo: n });
        desbordes.set(n, new Set(resultados.filter((r) => r.slide === n && r.resultado?.estado === "desborda").map((r) => r.campo)));
      }
      const motivo = await esperarImagenes(contenedor);
      if (cancelado) return;
      if (motivo) marcar("error", motivo);
      else {
        // Control del slide terminado: la misma medida que hace el lienzo, para revisarla desde afuera (data-control).
        const medidas = Array.from(contenedor.querySelectorAll<HTMLElement>(".slide-export")).flatMap((caja): MedidaSlide[] => {
          const n = Number(caja.dataset.slide);
          const slide = estado.lienzo.textos[n] ? caja.querySelector<SVGGElement>(`g.slide#slide-${n}`) : null;
          const m = slide ? medirSlideDOM(slide, n, desbordes.get(n)) : null;
          return m ? [m] : [];
        });
        document.documentElement.dataset.control = JSON.stringify(medirProblemas(medidas));
        marcar("listo");
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [svg, estado]);

  return (
    <div ref={raiz} className="exportar">
      {numeros.map((n) => (
        <div key={n} className="slide-export" data-slide={n} />
      ))}
    </div>
  );
}
