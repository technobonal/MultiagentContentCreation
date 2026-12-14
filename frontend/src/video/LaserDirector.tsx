/**
 * LaserDirector.tsx — VL2b · El láser con el que el Director «escribe» cada escena en la mesa de armado.
 *
 * Real, no un recorrido fijo: en cada cuadro lee DÓNDE está la mano del Director (que está volando) y QUÉ palabra
 * está entrando en el reproductor (`data-avance` de la animación real), y dibuja hacia ella un haz cónico
 * translúcido con mezcla de luz (screen), un núcleo brillante que termina en la línea de escaneo, la línea que
 * recorre la palabra al ritmo de su entrada y un brillo de impacto. Escribe los atributos del SVG directo (sin estado
 * de React por cuadro). Se monta una vez por escena (key) y se apaga solo. Con «reducir movimiento» no se muestra (CSS).
 */
import { useEffect, useRef, type RefObject } from "react";
import { conoDelHaz, palabraEnCurso, xEscaneo, type Caja } from "./laser.ts";

const DURACION_MS = 2600;

export function LaserDirector({
  mesaRef,
  manoRef,
}: {
  mesaRef: RefObject<HTMLElement | null>;
  manoRef: RefObject<HTMLElement | null>;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const grupo = useRef<SVGGElement>(null);
  const cono = useRef<SVGPolygonElement>(null);
  const degradado = useRef<SVGLinearGradientElement>(null);
  const nucleo = useRef<SVGLineElement>(null);
  const escaneo = useRef<SVGLineElement>(null);
  const impacto = useRef<SVGEllipseElement>(null);

  useEffect(() => {
    let cuadro = 0;
    let brillo = 0; // se enciende al encontrar una palabra entrando y se desvanece cuando no hay
    const inicio = performance.now();
    const paso = (ahora: number) => {
      const mesa = mesaRef.current;
      const mano = manoRef.current;
      const g = grupo.current;
      if (!mesa || !mano || !g || ahora - inicio > DURACION_MS) {
        if (g) g.style.opacity = "0";
        return;
      }
      const m = mesa.getBoundingClientRect();
      svg.current?.setAttribute("viewBox", `0 0 ${m.width} ${m.height}`);
      const palabras = Array.from(mesa.querySelectorAll<HTMLElement>("[data-palabra]"));
      const avances = palabras.map((p) => Number(p.dataset.avance ?? 0));
      const i = palabraEnCurso(avances);
      const palabra = i === null ? undefined : palabras[i];
      if (palabra && i !== null) {
        const r = palabra.getBoundingClientRect();
        const h = mano.getBoundingClientRect();
        // La herramienta va en la mano derecha, abajo a la derecha del personaje.
        const origen = { x: h.left - m.left + h.width * 0.8, y: h.top - m.top + h.height * 0.62 };
        const caja: Caja = { x: r.left - m.left, y: r.top - m.top, ancho: r.width, alto: r.height };
        const xe = xEscaneo(caja, avances[i] ?? 0);
        const yc = caja.y + caja.alto / 2;
        cono.current?.setAttribute("points", conoDelHaz(origen, caja).map((p) => `${p.x},${p.y}`).join(" "));
        degradado.current?.setAttribute("x1", String(origen.x));
        degradado.current?.setAttribute("y1", String(origen.y));
        degradado.current?.setAttribute("x2", String(caja.x + caja.ancho / 2));
        degradado.current?.setAttribute("y2", String(yc));
        nucleo.current?.setAttribute("x1", String(origen.x));
        nucleo.current?.setAttribute("y1", String(origen.y));
        nucleo.current?.setAttribute("x2", String(xe));
        nucleo.current?.setAttribute("y2", String(yc));
        escaneo.current?.setAttribute("x1", String(xe));
        escaneo.current?.setAttribute("x2", String(xe));
        escaneo.current?.setAttribute("y1", String(caja.y));
        escaneo.current?.setAttribute("y2", String(caja.y + caja.alto));
        impacto.current?.setAttribute("cx", String(xe));
        impacto.current?.setAttribute("cy", String(yc));
        impacto.current?.setAttribute("rx", String(Math.max(12, caja.alto * 0.7)));
        impacto.current?.setAttribute("ry", String(Math.max(10, caja.alto * 0.6)));
        brillo = Math.min(1, brillo + 0.35);
      } else {
        brillo *= 0.82;
      }
      // Parpadeo leve, como un haz real.
      g.style.opacity = String(brillo * (0.86 + Math.random() * 0.14));
      cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [mesaRef, manoRef]);

  return (
    <svg ref={svg} className="laser-director" aria-hidden="true">
      <defs>
        <linearGradient ref={degradado} id="laser-cono" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#E879F9" stopOpacity="0.05" />
          <stop offset="1" stopColor="#22D3EE" stopOpacity="0.32" />
        </linearGradient>
        <radialGradient id="laser-impacto">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="0.4" stopColor="#22D3EE" stopOpacity="0.3" />
          <stop offset="1" stopColor="#22D3EE" stopOpacity="0" />
        </radialGradient>
      </defs>
      <g ref={grupo} style={{ opacity: 0 }}>
        <polygon ref={cono} fill="url(#laser-cono)" />
        <line ref={nucleo} className="laser-nucleo" />
        <ellipse ref={impacto} fill="url(#laser-impacto)" />
        <line ref={escaneo} className="laser-escaneo" />
      </g>
    </svg>
  );
}
