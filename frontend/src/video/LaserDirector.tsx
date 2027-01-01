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
 * RV3 (`pilotoRef`): el Director entero vuela con cada palabra que entra (se para debajo, sigue la línea de escaneo y
 * se balancea) y avisa la palabra nueva (`onPalabra`) para cambiar de rol. Al terminar, vuelve a su lugar.
 */
import { useEffect, useRef, type RefObject } from "react";
import {
  acercar, avanceEscrito, avanceFoto, avanceSintetico, conoDelHaz, franjasDeRenglon, mascaraEscrita, objetivoLaser, puntoPiloto, sueloDelTexto, veloDeFoto, xEscaneo,
  type Caja, type Punto, type TrozoEscrito,
} from "./laser.ts";

const DURACION_MS = 3200;
// El reloj del láser arranca con la primera palabra pintada (Peluche tarda en dibujar sus pelos): cuánto se la espera.
const ESPERA_TEXTO_MS = 1200;

/** Caja de un elemento en coordenadas de la mesa, recortada a la mesa (la foto se agranda un poco con el zoom). */
function cajaEnMesa(el: Element | Range, m: DOMRect): Caja {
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

/** Una palabra del video: dónde medirla (el elemento marcado o el trozo de texto), su texto y su avance real si lo hay. */
interface PalabraEnMesa {
  readonly medir: Element | Range;
  readonly texto: string;
  readonly avance: number | null;
}

/**
 * Las palabras que está escribiendo el video. Las que el estilo marca con `data-palabra`; si no marca ninguna (los
 * títulos con efecto y algunas frases), cada palabra del texto visible del reproductor, medida con un Range.
 */
export function palabrasDelVideo(mesa: HTMLElement): PalabraEnMesa[] {
  const marcadas = Array.from(mesa.querySelectorAll<HTMLElement>(".mesa-player [data-palabra]"));
  if (marcadas.length > 0) {
    // Zine marca letra por letra: la palabra es el grupo que las contiene.
    const unidades = new Set(marcadas.map((el) => {
      const padre = el.parentElement;
      const letras = padre && padre.childElementCount > 1 && Array.from(padre.children).every((h) => (h.textContent ?? "").trim().length <= 1);
      return letras ? padre : el;
    }));
    return Array.from(unidades, (el) => ({
      medir: el,
      texto: (el.textContent ?? "").trim(),
      avance: el.dataset.avance !== undefined ? Number(el.dataset.avance) : null,
    }));
  }
  const reproductor = mesa.querySelector(".mesa-player");
  if (!reproductor) return [];
  const palabras: (PalabraEnMesa & { alto: number })[] = [];
  // Peluche y otros efectos dibujan el mismo texto en varias capas: una palabra cuenta una sola vez por lugar.
  const vistas = new Set<string>();
  const recorrido = document.createTreeWalker(reproductor, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.parentElement?.closest("style, script, title, defs") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let nodo = recorrido.nextNode(); nodo; nodo = recorrido.nextNode()) {
    const texto = nodo.textContent ?? "";
    for (const m of texto.matchAll(/\S+/g)) {
      const rango = document.createRange();
      rango.setStart(nodo, m.index);
      rango.setEnd(nodo, m.index + m[0].length);
      const r = rango.getBoundingClientRect();
      const lugar = `${m[0]}@${Math.round((r.left + r.width / 2) / 12)},${Math.round((r.top + r.height / 2) / 12)}`;
      // Solo palabras (con letras o cifras): los adornos «▶» o «★» no se «escriben».
      if (r.width > 2 && r.height > 2 && /[\p{L}\p{N}]/u.test(m[0]) && !vistas.has(lugar)) {
        vistas.add(lugar);
        palabras.push({ medir: rango, texto: m[0], avance: null, alto: r.height });
      }
    }
  }
  // La letra chica (la marca, el usuario) no se escribe: ya está puesta, como en los estilos que marcan sus palabras.
  const mayor = Math.max(0, ...palabras.map((p) => p.alto));
  return palabras.filter((p) => p.alto >= mayor * 0.4);
}

const PROPS_MASCARA = ["mask-image", "mask-position", "mask-size", "mask-repeat", "mask-clip"] as const;

/** Elemento que lleva la máscara de una palabra: el que contiene su texto (con sus sombras, hebras y efectos). */
const contenedorDe = (p: PalabraEnMesa): HTMLElement | null => {
  const el = p.medir instanceof Range ? p.medir.startContainer.parentElement : p.medir;
  return el instanceof HTMLElement ? el : null;
};

/** Adornos de una sola palabra (resaltador, subrayado, sombra de papel): se pintan junto con ella, no antes. */
function adornosDe(bloque: HTMLElement): (HTMLElement | SVGElement)[] {
  const padre = bloque.parentElement;
  if (!bloque.hasAttribute("data-palabra") || !padre || padre.querySelectorAll("[data-palabra]").length !== 1) return [];
  return Array.from(padre.children).filter(
    (el): el is HTMLElement | SVGElement => el !== bloque && el.getAttribute("aria-hidden") === "true" && "style" in el,
  );
}

/**
 * Tapa en cada bloque de texto lo que el láser todavía no escribió. La máscara va en píxeles propios del elemento
 * (el reproductor escala con transform) y con aire alrededor, para no cortar bordes, brillos ni pelos.
 */
function taparLoNoEscrito(palabras: readonly PalabraEnMesa[], avances: readonly number[], tocados: Set<HTMLElement | SVGElement>): void {
  const porBloque = new Map<HTMLElement, { caja: Caja; avance: number }[]>();
  for (const p of palabras) {
    const bloque = contenedorDe(p);
    if (bloque) porBloque.set(bloque, []);
  }
  palabras.forEach((p, i) => {
    const r = p.medir.getBoundingClientRect();
    // Una palabra destacada puede ir en un bloque dentro de otro (Marcador): cuenta en los dos, o el de afuera la corta.
    for (let bloque = contenedorDe(p); bloque; bloque = bloque.parentElement) {
      const lista = porBloque.get(bloque);
      if (!lista) continue;
      const b = bloque.getBoundingClientRect();
      const escala = b.width > 0 && bloque.offsetWidth > 0 ? bloque.offsetWidth / b.width : 1;
      lista.push({
        caja: { x: (r.left - b.left) * escala, y: (r.top - b.top) * escala, ancho: r.width * escala, alto: r.height * escala },
        avance: avances[i] ?? 0,
      });
    }
  });
  const vigentes = new Set<HTMLElement | SVGElement>();
  const enmascarar = (el: HTMLElement | SVGElement, m: ReturnType<typeof mascaraEscrita>) => {
    el.style.setProperty("mask-image", m.image);
    el.style.setProperty("mask-position", m.position);
    el.style.setProperty("mask-size", m.size);
    el.style.setProperty("mask-repeat", "no-repeat");
    el.style.setProperty("mask-clip", "no-clip");
    vigentes.add(el);
    tocados.add(el);
  };
  for (const [bloque, lista] of porBloque) {
    const franjas = franjasDeRenglon(lista.map((l) => l.caja));
    const trozos = lista.flatMap(({ caja, avance }, i): TrozoEscrito[] => {
      if (avance <= 0) return [];
      const aire = caja.alto * 0.3;
      const [desde, hasta] = franjas[i]!;
      return [{ x: caja.x - aire, y: desde, ancho: caja.ancho * avance + aire * (avance >= 1 ? 2 : 1), alto: hasta - desde }];
    });
    enmascarar(bloque, mascaraEscrita(trozos));
    const avance = lista[0]?.avance ?? 0;
    for (const adorno of adornosDe(bloque)) {
      // Terminada la palabra, el adorno queda libre (sus bordes pueden salirse de su caja).
      if (avance < 1) enmascarar(adorno, { image: "linear-gradient(#000, #000)", position: "0 0", size: `${(avance * 100).toFixed(1)}% 100%` });
    }
  }
  for (const el of tocados) if (!vigentes.has(el)) destaparElemento(el, tocados);
}

function destaparElemento(el: HTMLElement | SVGElement, tocados: Set<HTMLElement | SVGElement>): void {
  for (const prop of PROPS_MASCARA) el.style.removeProperty(prop);
  tocados.delete(el);
}

export function LaserDirector({
  mesaRef,
  manoRef,
  hayFoto,
  musica = false,
  pilotoRef,
  onPalabra,
}: {
  mesaRef: RefObject<HTMLElement | null>;
  manoRef: RefObject<HTMLElement | null>;
  hayFoto: boolean;
  musica?: boolean;
  pilotoRef?: RefObject<HTMLElement | null>;
  onPalabra?: (indice: number, texto: string) => void;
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
    const montado = performance.now();
    let inicio: number | null = null;
    const quieto = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    const piloto = quieto ? null : (pilotoRef?.current ?? null);
    let base: Punto | null = null; // centro del Director sin vuelo, medido en el primer cuadro
    let vuelo: Punto = { x: 0, y: 0 };
    let ultimaPalabra = -1;
    // RV3b: bloques de texto tapados hasta que el láser los escribe; al terminar se destapan enteros.
    const tapados = new Set<HTMLElement | SVGElement>();
    const destapar = () => {
      for (const el of tapados) destaparElemento(el, tapados);
    };
    const aterrizar = () => {
      if (!piloto) return;
      piloto.removeAttribute("data-piloto");
      piloto.style.translate = "0px 0px";
    };
    const atributos = (el: Element | null, valores: Record<string, number>) => {
      for (const [k, v] of Object.entries(valores)) el?.setAttribute(k, String(v));
    };
    const paso = (ahora: number) => {
      const mesa = mesaRef.current;
      const mano = manoRef.current;
      const g = grupo.current;
      const ms = inicio === null ? 0 : ahora - inicio;
      if (!mesa || !mano || !g || ms > DURACION_MS) {
        if (g) g.style.opacity = "0";
        aterrizar();
        destapar();
        if (velo.current) velo.current.style.display = "none";
        return;
      }
      const m = mesa.getBoundingClientRect();
      svg.current?.setAttribute("viewBox", `0 0 ${m.width} ${m.height}`);
      // El avance va por tiempo, en orden; donde el estilo informa `data-avance`, la palabra además espera a entrar.
      const palabras = palabrasDelVideo(mesa);
      if (hayFoto || musica) inicio ??= montado;
      else if (palabras.length > 0 || ahora - montado > ESPERA_TEXTO_MS) inicio ??= ahora;
      const avances = palabras.map((p, i) => avanceEscrito(p.avance, avanceSintetico(i, palabras.length, ms, hayFoto)));
      if (!musica && !quieto) taparLoNoEscrito(palabras, avances, tapados);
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
          caja = cajaEnMesa(palabra.medir, m);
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
      if (piloto) {
        if (!base) {
          base = { x: h.left - m.left + h.width / 2, y: h.top - m.top + h.height / 2 };
          piloto.setAttribute("data-piloto", "");
        }
        const enPalabra = objetivo?.tipo === "palabra" && caja ? objetivo.indice : null;
        const destino = enPalabra !== null && caja
          ? puntoPiloto(
              caja, avances[enPalabra] ?? 0, m.width, m.height, undefined,
              sueloDelTexto(palabras.map((p) => cajaEnMesa(p.medir, m)), caja),
            )
          : base;
        vuelo = acercar(vuelo, { x: destino.x - base.x, y: destino.y - base.y });
        const balanceo = Math.sin(ms / 150) * 5;
        piloto.style.translate = `${vuelo.x.toFixed(1)}px ${(vuelo.y + balanceo).toFixed(1)}px`;
        if (enPalabra !== null && enPalabra !== ultimaPalabra) {
          ultimaPalabra = enPalabra;
          onPalabra?.(enPalabra, palabras[enPalabra]?.texto ?? "");
        }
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
    return () => {
      cancelAnimationFrame(cuadro);
      aterrizar();
      destapar();
    };
  }, [mesaRef, manoRef, hayFoto, musica, pilotoRef, onPalabra]);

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
