/**
 * LaserDirector.tsx — VL2b · El láser con el que el Director «escribe» cada escena en la mesa de armado.
 *
 * Real, no un recorrido fijo: en cada cuadro lee DÓNDE está la mano del Director (que está volando) y QUÉ palabra
 * está entrando en el reproductor (`data-avance` de la animación real), y dibuja hacia ella un haz cónico
 * translúcido con mezcla de luz (screen), un núcleo brillante que termina en la línea de escaneo, la línea que
 * recorre la palabra al ritmo de su entrada y un brillo de impacto. Escribe los atributos del SVG directo (sin estado
 * de React por cuadro). Se monta una vez por escena (key) y se apaga solo. Con «reducir movimiento» no se muestra (CSS).
 *
 * F2: si la escena trae la foto que eligió el Director (`data-foto`), primero la «imprime»: un velo la tapa y se
 * retira detrás de una línea de escaneo horizontal que baja; la mesa recién después reproduce la escena (palabras).
 * DM1 (`musica`): apunta a la tarjeta de la pista que eligió el Director y la recorre de izquierda a derecha.
 */
import { useEffect, useRef, type RefObject } from "react";
import { avanceFoto, conoDelHaz, objetivoLaser, veloDeFoto, xEscaneo, type Caja } from "./laser.ts";

const DURACION_MS = 3200;

/** Caja de un elemento en coordenadas de la mesa, recortada a la mesa (la foto se agranda un poco con el zoom). */
function cajaEnMesa(el: Element, m: DOMRect): Caja {
  const r = el.getBoundingClientRect();
  const x = Math.max(r.left, m.left) - m.left;
  const y = Math.max(r.top, m.top) - m.top;
  return {
    x,
    y,
    ancho: Math.min(r.right, m.right) - m.left - x,
    alto: Math.min(r.bottom, m.bottom) - m.top - y,
  };
}

export function LaserDirector({
  mesaRef,
  manoRef,
  hayFoto,
  musica = false,
}: {
  mesaRef: RefObject<HTMLElement | null>;
  manoRef: RefObject<HTMLElement | null>;
  hayFoto: boolean;
  musica?: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  const grupo = useRef<SVGGElement>(null);
  const cono = useRef<SVGPolygonElement>(null);
  const degradado = useRef<SVGLinearGradientElement>(null);
  const nucleo = useRef<SVGLineElement>(null);
  const escaneo = useRef<SVGLineElement>(null);
  const impacto = useRef<SVGEllipseElement>(null);
  const velo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cuadro = 0;
    let brillo = 0; // se enciende al encontrar algo que escribir y se desvanece cuando no hay
    const inicio = performance.now();
    const atributos = (el: Element | null, valores: Record<string, number>) => {
      for (const [k, v] of Object.entries(valores)) el?.setAttribute(k, String(v));
    };
    const paso = (ahora: number) => {
      const mesa = mesaRef.current;
      const mano = manoRef.current;
      const g = grupo.current;
      const ms = ahora - inicio;
      if (!mesa || !mano || !g || ms > DURACION_MS) {
        if (g) g.style.opacity = "0";
        if (velo.current) velo.current.style.display = "none";
        return;
      }
      const m = mesa.getBoundingClientRect();
      svg.current?.setAttribute("viewBox", `0 0 ${m.width} ${m.height}`);
      const palabras = Array.from(mesa.querySelectorAll<HTMLElement>("[data-palabra]"));
      const avances = palabras.map((p) => Number(p.dataset.avance ?? 0));
      // La caja de la foto es la de su marco (en el póster, el círculo): el velo copia su forma.
      const marco = hayFoto ? mesa.querySelector("[data-foto]")?.parentElement : null;
      const cajaFoto = marco ? cajaEnMesa(marco, m) : null;

      // El velo tapa lo que falta imprimir de la foto, desde la línea de escaneo hacia abajo.
      const tapa = cajaFoto ? veloDeFoto(true, ms) : 0;
      if (velo.current) {
        velo.current.style.display = cajaFoto && tapa > 0 ? "block" : "none";
        if (cajaFoto && marco && tapa > 0) {
          const radio = getComputedStyle(marco).borderRadius;
          Object.assign(velo.current.style, {
            left: `${cajaFoto.x}px`,
            top: `${cajaFoto.y}px`,
            width: `${cajaFoto.ancho}px`,
            height: `${cajaFoto.alto}px`,
            borderRadius: radio.endsWith("%") ? radio : "0",
            clipPath: `inset(${(1 - tapa) * 100}% 0 0 0)`,
          });
        }
      }

      const objetivo = objetivoLaser(avances, cajaFoto !== null, ms);
      const h = mano.getBoundingClientRect();
      // La herramienta va en la mano derecha, abajo a la derecha del personaje.
      const origen = { x: h.left - m.left + h.width * 0.8, y: h.top - m.top + h.height * 0.62 };
      let fin: { x: number; y: number } | null = null;
      let caja: Caja | null = null;
      const tarjeta = musica ? mesa.querySelector("[data-musica]") : null;
      const impreso = avanceFoto(ms); // mismo ritmo de impreso que la foto (y que la animación de la tarjeta)
      if (tarjeta && impreso > 0 && impreso < 1) {
        caja = cajaEnMesa(tarjeta, m);
        fin = { x: xEscaneo(caja, impreso), y: caja.y + caja.alto / 2 };
        atributos(escaneo.current, { x1: fin.x, x2: fin.x, y1: caja.y, y2: caja.y + caja.alto });
      } else if (musica) {
        // Sin tarjeta que imprimir (todavía o ya), el láser descansa.
      } else if (objetivo?.tipo === "palabra") {
        const palabra = palabras[objetivo.indice];
        if (palabra) {
          caja = cajaEnMesa(palabra, m);
          fin = { x: xEscaneo(caja, avances[objetivo.indice] ?? 0), y: caja.y + caja.alto / 2 };
          atributos(escaneo.current, { x1: fin.x, x2: fin.x, y1: caja.y, y2: caja.y + caja.alto });
        }
      } else if (objetivo?.tipo === "foto" && cajaFoto) {
        caja = cajaFoto;
        const y = cajaFoto.y + objetivo.avance * cajaFoto.alto;
        // El núcleo va y viene a lo largo de la línea, como un cabezal que imprime.
        fin = { x: cajaFoto.x + cajaFoto.ancho * (0.5 + 0.42 * Math.sin(ms / 70)), y };
        atributos(escaneo.current, { x1: cajaFoto.x, x2: cajaFoto.x + cajaFoto.ancho, y1: y, y2: y });
      }
      if (caja && fin) {
        cono.current?.setAttribute("points", conoDelHaz(origen, caja).map((p) => `${p.x},${p.y}`).join(" "));
        atributos(degradado.current, { x1: origen.x, y1: origen.y, x2: caja.x + caja.ancho / 2, y2: caja.y + caja.alto / 2 });
        atributos(nucleo.current, { x1: origen.x, y1: origen.y, x2: fin.x, y2: fin.y });
        const r = objetivo?.tipo === "foto" ? 18 : Math.max(12, caja.alto * 0.7);
        atributos(impacto.current, { cx: fin.x, cy: fin.y, rx: r, ry: objetivo?.tipo === "foto" ? 10 : Math.max(10, caja.alto * 0.6) });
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
  }, [mesaRef, manoRef, hayFoto, musica]);

  return (
    <>
      {hayFoto && <div ref={velo} className="velo-foto" aria-hidden="true" />}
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
    </>
  );
}
