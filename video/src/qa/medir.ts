// Medidas del QA de estilos (solo DOM, sin React). Regla: lo que está en `aria-hidden` es decorado (copias de sombra,
// glitch) y no cuenta; `data-qa-cinta` marca los textos que se deslizan a propósito fuera del cuadro.
import { cifras, contarHasta } from "../comun/texto";
import { ALTO, ANCHO, type Escena, type Guion } from "../guion";

export type Fallo = {
  tipo: "falta_texto" | "fuera_del_cuadro" | "encimado" | "numero_distinto";
  detalle: string;
};

type Caja = { x0: number; y0: number; x1: number; y1: number };
type Letra = { c: string; caja: Caja; visible: boolean; cinta: boolean; bloque: Element };

const MARGEN = 16; // px: más cerca del borde que esto ya se ve cortado
const OPACIDAD_MINIMA = 0.5;

const normal = (t: string): string => t.normalize("NFD").replace(/\p{M}/gu, "").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");
const cruzar = (a: Caja, b: Caja): Caja => ({ x0: Math.max(a.x0, b.x0), y0: Math.max(a.y0, b.y0), x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1) });
const area = (c: Caja): number => Math.max(0, c.x1 - c.x0) * Math.max(0, c.y1 - c.y0);
const deRect = (r: DOMRect, o: DOMRect): Caja => ({ x0: r.left - o.left, y0: r.top - o.top, x1: r.right - o.left, y1: r.bottom - o.top });
/** El centro de la letra (la caja de la tipografía trae aire arriba, abajo y a los lados). */
const nucleo = (c: Caja): Caja => {
  const dx = (c.x1 - c.x0) * 0.25;
  const dy = (c.y1 - c.y0) * 0.3;
  return { x0: c.x0 + dx, y0: c.y0 + dy, x1: c.x1 - dx, y1: c.y1 - dy };
};

/** Lo que recorta `clip-path: inset(...)`, en porcentajes o px. */
function recorteInset(el: Element, clip: string, origen: DOMRect): Caja | undefined {
  const m = /^inset\(([^)]*?)(?:\s+round.*)?\)$/.exec(clip);
  if (!m) return undefined;
  const v = (m[1] ?? "").trim().split(/\s+/);
  const [arriba = "0", der = arriba, abajo = arriba, izq = der] = v;
  const c = deRect(el.getBoundingClientRect(), origen);
  const px = (t: string, total: number) => (t.endsWith("%") ? (parseFloat(t) / 100) * total : parseFloat(t) || 0);
  const w = c.x1 - c.x0;
  const h = c.y1 - c.y0;
  return { x0: c.x0 + px(izq, w), y0: c.y0 + px(arriba, h), x1: c.x1 - px(der, w), y1: c.y1 - px(abajo, h) };
}

type Punto = { x: number; y: number };

/** `clip-path: polygon(...)` en %, como los papeles rotos: sus puntos en px del panel. */
function recortePoligono(el: Element, clip: string, origen: DOMRect): Punto[] | undefined {
  const m = /^polygon\((.*)\)$/.exec(clip);
  if (!m) return undefined;
  const c = deRect(el.getBoundingClientRect(), origen);
  return (m[1] ?? "").split(",").map((par) => {
    const [x = 0, y = 0] = par.trim().split(/\s+/).map(parseFloat);
    return { x: c.x0 + (x / 100) * (c.x1 - c.x0), y: c.y0 + (y / 100) * (c.y1 - c.y0) };
  });
}

function adentro(p: Punto, poligono: Punto[]): boolean {
  let si = false;
  poligono.forEach((a, i) => {
    const b = poligono[(i + 1) % poligono.length]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) si = !si;
  });
  return si;
}

/** ¿El papel se come el costado de la letra? Se miran los dos lados, a media altura. */
const enteraEn = (c: Caja, poligono: Punto[]): boolean =>
  [0.12, 0.88].every((fx) => [0.4, 0.6].every((fy) => adentro({ x: c.x0 + fx * (c.x1 - c.x0), y: c.y0 + fy * (c.y1 - c.y0) }, poligono)));

type Contexto = { opacidad: number; recorte: Caja; poligonos: Punto[][]; cinta: boolean };

function recorrer(nodo: Element, ctx: Contexto, origen: DOMRect, letras: Letra[]): void {
  if (nodo.getAttribute("aria-hidden") === "true") return;
  const estilo = getComputedStyle(nodo);
  if (estilo.display === "none") return;
  let recorte = ctx.recorte;
  if (estilo.overflowX !== "visible" || estilo.overflowY !== "visible") recorte = cruzar(recorte, deRect(nodo.getBoundingClientRect(), origen));
  const inset = estilo.clipPath && estilo.clipPath !== "none" ? recorteInset(nodo, estilo.clipPath, origen) : undefined;
  if (inset) recorte = cruzar(recorte, inset);
  const poligono = recortePoligono(nodo, estilo.clipPath, origen);
  const poligonos = poligono ? [...ctx.poligonos, poligono] : ctx.poligonos;
  const propio: Contexto = { opacidad: ctx.opacidad * Number(estilo.opacity), recorte, poligonos, cinta: ctx.cinta || nodo.hasAttribute("data-qa-cinta") };
  for (const hijo of nodo.childNodes) {
    if (hijo instanceof Element) recorrer(hijo, propio, origen, letras);
    else if (hijo.nodeType === Node.TEXT_NODE) {
      const texto = hijo.textContent ?? "";
      const rango = document.createRange();
      for (let i = 0; i < texto.length; i++) {
        if (!normal(texto[i]!)) continue;
        rango.setStart(hijo, i);
        rango.setEnd(hijo, i + 1);
        const caja = deRect(rango.getBoundingClientRect(), origen);
        const centro = nucleo(caja);
        const visible = estilo.visibility === "visible" && propio.opacidad >= OPACIDAD_MINIMA && area(centro) > 0 && area(cruzar(centro, recorte)) >= area(centro) * 0.85 && poligonos.every((p) => enteraEn(caja, p));
        letras.push({ c: normal(texto[i]!), caja, visible, cinta: propio.cinta, bloque: nodo });
      }
    }
  }
}

/** Busca las palabras de `esperado`, en orden, entre las letras visibles: cuáles faltan y qué letras sobran. */
export function buscarPalabras(esperado: string, visible: string): { faltan: string[]; resto: string } {
  const entero = visible.indexOf(normal(esperado));
  if (entero >= 0) return { faltan: [], resto: `${visible.slice(0, entero)}|${visible.slice(entero + normal(esperado).length)}` };
  let desde = 0;
  let resto = "";
  const faltan = esperado.split(/\s+/).filter((palabra) => {
    const n = normal(palabra);
    if (!n) return false;
    const donde = visible.indexOf(n, desde);
    if (donde < 0) return true;
    resto += `${visible.slice(desde, donde)}|`;
    desde = donde + n.length;
    return false;
  });
  return { faltan, resto: resto + visible.slice(desde) };
}

/**
 * El número grande tiene que ser una cifra del texto y terminar en su valor exacto (4,5 no es 5; 12.500 no es 12). Se
 * busca entero y aparte de la frase. «Tapado»: es el correcto pero no se ve completo (se corrige como cualquier texto).
 */
export function estadoDelNumero(escena: { texto: string; numero: number }, visible: string, todo: string): "bien" | "tapado" | "distinto" {
  if (!cifras(escena.texto).some((c) => c.valor === escena.numero)) return "distinto";
  const esperado = normal(contarHasta(1, escena));
  const esta = (cadena: string) => (buscarPalabras(escena.texto, cadena).resto.match(/\d+/g) ?? []).some((n) => n === esperado);
  if (esta(visible)) return "bien";
  return esta(todo) ? "tapado" : "distinto";
}

const muestra = (letras: Letra[]): string => letras.map((l) => l.c).join("").slice(0, 40);

export function medirPanel(panel: Element, escena: Escena, guion: Guion): Fallo[] {
  const letras: Letra[] = [];
  recorrer(panel, { opacidad: 1, recorte: { x0: 0, y0: 0, x1: ANCHO, y1: ALTO }, poligonos: [], cinta: false }, panel.getBoundingClientRect(), letras);
  const visibles = letras.filter((l) => l.visible);
  const cadena = visibles.map((l) => l.c).join("");
  const fallos: Fallo[] = [];

  const falta = (nombre: string, texto: string) => {
    const palabras = buscarPalabras(texto, cadena).faltan;
    if (palabras.length > 0) fallos.push({ tipo: "falta_texto", detalle: `${nombre}: ${palabras.slice(0, 6).join(" ")}${palabras.length > 6 ? ` (+${palabras.length - 6})` : ""}` });
  };
  falta("texto", escena.texto);
  if (escena.tipo === "cierre") falta("atribución", guion.atribucion);
  if (escena.tipo === "cierre" && guion.firma?.usuario) falta("usuario", guion.firma.usuario);
  if (escena.tipo === "dato") {
    if (escena.unidad) falta("unidad", escena.unidad);
    const esperado = contarHasta(1, escena);
    const estado = estadoDelNumero(escena, cadena, letras.map((l) => l.c).join(""));
    if (estado === "tapado") fallos.push({ tipo: "falta_texto", detalle: `número: ${esperado}` });
    if (estado === "distinto") fallos.push({ tipo: "numero_distinto", detalle: `se esperaba ${esperado}` });
  }

  const afuera = letras.filter((l) => {
    if (l.cinta || !l.c) return false;
    const { x0, x1, y0, y1 } = l.caja;
    const cy = (y1 - y0) * 0.2;
    return x1 > x0 && (x0 < MARGEN || x1 > ANCHO - MARGEN || y0 + cy < MARGEN || y1 - cy > ALTO - MARGEN);
  });
  if (afuera.length > 0) {
    const px = Math.max(...afuera.map(({ caja: c }) => Math.max(-c.x0, c.x1 - ANCHO, -c.y0, c.y1 - ALTO)));
    fallos.push({ tipo: "fuera_del_cuadro", detalle: `${muestra(afuera)} (${Math.round(px)} px)` });
  }

  // Letras distintas en el mismo lugar: dos bloques encimados. La misma letra repetida es una copia de color o sombra.
  const quietas = visibles.filter((l) => !l.cinta).map((l) => ({ ...l, n: nucleo(l.caja) }));
  const pisadas = quietas.filter((a) =>
    quietas.some((b) => a.bloque !== b.bloque && a.c !== b.c && area(cruzar(a.n, b.n)) > 0.15 * Math.min(area(a.n), area(b.n))),
  );
  if (pisadas.length > 2) fallos.push({ tipo: "encimado", detalle: muestra(pisadas) });
  return fallos;
}
