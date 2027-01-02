/**
 * peluche.ts — El Peluche con hebras dibujadas (técnica «esparcido sobre campo de distancia», docs/efectos-texto).
 *
 * Después del ajuste del texto, cada título con `efecto-peluche` del slide activo recibe una imagen con miles de
 * hebras, dibujada en un canvas a partir de los renglones tal como los acomodó el navegador. El texto verificado sigue
 * en el div, debajo e intacto (solo se vuelve transparente): el efecto nunca escribe ni cambia una palabra. Si no hay
 * canvas (pruebas, navegador raro) queda el filtro SVG de efectos.ts como respaldo.
 *
 * Es sincrónico a propósito: la descarga fotografía cada slide apenas termina `pintarLienzo`.
 */

/**
 * Pelajes de la paleta aurora: cuerpo, raíz oscura y punta clara. El magenta es el aprobado por Frank (variante
 * «medio», 2026-12-22). El pelaje se elige según el fondo del slide: magenta sobre fondo magenta se fundía.
 */
export interface Pelaje { color: Rgb; oscuro: Rgb; claro: Rgb }
export const PELAJES: Record<"magenta" | "violeta" | "cian", Pelaje> = {
  magenta: { color: [240, 70, 170], oscuro: [90, 10, 70], claro: [255, 200, 240] },
  violeta: { color: [160, 90, 245], oscuro: [45, 15, 95], claro: [225, 205, 255] },
  cian: { color: [50, 200, 235], oscuro: [10, 60, 95], claro: [210, 250, 255] },
};

/** «#rrggbb» o «rgb(r, g, b)» -> [r, g, b]; null si no es un color liso (un degradado, «none»). */
export function leerColor(texto: string | null | undefined): Rgb | null {
  const t = (texto ?? "").trim();
  const hex = /^#?([0-9a-f]{6})$/i.exec(t);
  if (hex) { const n = parseInt(hex[1]!, 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
  const rgb = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)(?:[\s,/]+([\d.]+))?/i.exec(t);
  if (rgb && (rgb[4] === undefined || Number(rgb[4]) > 0.5)) return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  return null;
}

/** El pelaje que más se distingue de un color de fondo (sin color legible, el magenta). */
export function pelajePara(fondo: string | null | undefined): keyof typeof PELAJES {
  const f = leerColor(fondo);
  if (!f) return "magenta";
  // Distancia con pesos de la percepción (más sensible al verde): basta para separar tonos y claridad.
  const dist = (c: Rgb) => Math.hypot((c[0] - f[0]) * 0.3, (c[1] - f[1]) * 0.59, (c[2] - f[2]) * 0.11);
  let mejor: keyof typeof PELAJES = "magenta";
  // El magenta (aprobado) gana salvo que se funda: otro lo reemplaza solo si se distingue claramente más.
  if (dist(PELAJES.magenta.color) >= 70) return mejor;
  for (const k of ["violeta", "cian"] as const) if (dist(PELAJES[k].color) > dist(PELAJES[mejor].color)) mejor = k;
  return mejor;
}
/** Medidas del prototipo, en proporción a una letra de 300 px. */
const LARGO_300 = 14;
const GROSOR_300 = 1.2;
/** Cuánto pelo cubre cada píxel de letra (densidad × largo × grosor del prototipo): fija el aspecto a cualquier tamaño. */
const COBERTURA = 0.45 * LARGO_300 * GROSOR_300;
/** Tonos por pasada: las hebras de un mismo tono se trazan juntas (un solo stroke), mucho más rápido que una por una. */
const TONOS = 28;
const LADO_MAX = 2600;

type Rgb = [number, number, number];
export interface Renglon { texto: string; x: number; base: number }
export interface Lamina { url: string; x: number; y: number; ancho: number; alto: number }

function rng(semilla: number): () => number {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function semillaDe(texto: string): number {
  let h = 2166136261;
  for (let i = 0; i < texto.length; i++) h = Math.imul(h ^ texto.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Ruido de valor suave: el campo de peinado del pelo. */
function ruido2(semilla: number): (x: number, y: number) => number {
  const r = rng(semilla);
  const g = Float32Array.from({ length: 256 * 256 }, r);
  const v = (x: number, y: number) => g[((y & 255) << 8) + (x & 255)]!;
  const s = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = s(x - xi), yf = s(y - yi);
    const a = v(xi, yi), b = v(xi + 1, yi), c = v(xi, yi + 1), d = v(xi + 1, yi + 1);
    return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
  };
}

/** Distancia de cada píxel de letra al borde (chamfer 3-4, dos pasadas), en píxeles. */
export function distancia(m: Uint8Array, W: number, H: number): Float32Array {
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) d[i] = m[i] ? 1e9 : 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x;
    if (d[i]) d[i] = Math.min(d[i]!, d[i - 1]! + 3, d[i - W]! + 3, d[i - W - 1]! + 4, d[i - W + 1]! + 4);
  }
  for (let y = H - 2; y > 0; y--) for (let x = W - 2; x > 0; x--) {
    const i = y * W + x;
    if (d[i]) d[i] = Math.min(d[i]!, d[i + 1]! + 3, d[i + W]! + 3, d[i + W + 1]! + 4, d[i + W - 1]! + 4);
  }
  for (let i = 0; i < W * H; i++) d[i] = d[i]! / 3;
  return d;
}

/**
 * Suaviza la distancia con un promedio por caja (horizontal y vertical, en dos pasadas cada uno). La distancia viene
 * en escalones; en una cifra gigante cada escalón cambiaba de golpe la luz de las hebras y dibujaba anillos oscuros
 * como curvas de nivel. Solo se suaviza dentro de la letra: afuera sigue en cero.
 */
export function suavizar(d: Float32Array, m: Uint8Array, W: number, H: number, radio: number): Float32Array {
  if (radio < 1) return d;
  let a: Float32Array = d, b: Float32Array = new Float32Array(W * H);
  const n = 2 * radio + 1;
  for (let pasada = 0; pasada < 2; pasada++) {
    for (let y = 0; y < H; y++) {
      let suma = 0;
      for (let x = -radio; x <= radio; x++) suma += a[y * W + Math.min(W - 1, Math.max(0, x))]!;
      for (let x = 0; x < W; x++) {
        b[y * W + x] = suma / n;
        suma += a[y * W + Math.min(W - 1, x + radio + 1)]! - a[y * W + Math.max(0, x - radio)]!;
      }
    }
    [a, b] = [b, a];
    for (let x = 0; x < W; x++) {
      let suma = 0;
      for (let y = -radio; y <= radio; y++) suma += a[Math.min(H - 1, Math.max(0, y)) * W + x]!;
      for (let y = 0; y < H; y++) {
        b[y * W + x] = suma / n;
        suma += a[Math.min(H - 1, y + radio + 1) * W + x]! - a[Math.max(0, y - radio) * W + x]!;
      }
    }
    [a, b] = [b, a];
  }
  for (let i = 0; i < W * H; i++) if (!m[i]) a[i] = 0;
  return a;
}

const mezcla = (a: Rgb, b: Rgb, t: number): string =>
  `rgb(${Math.round(a[0] + (b[0] - a[0]) * t)},${Math.round(a[1] + (b[1] - a[1]) * t)},${Math.round(a[2] + (b[2] - a[2]) * t)})`;

/**
 * Dibuja el peluche de unos renglones en un canvas nuevo. `fuente` es la letra CSS completa ya escalada
 * («700 186px "Fredoka"»), `tam` su tamaño en px del canvas y `espacio` el aire entre letras en px.
 */
export function dibujarHebras(renglones: Renglon[], W: number, H: number, fuente: string, tam: number, espacio: number, semilla: number,
  pelaje: Pelaje = PELAJES.magenta): HTMLCanvasElement | null {
  const { color: COLOR, oscuro: OSCURO, claro: CLARO } = pelaje;
  const lienzo = document.createElement("canvas");
  lienzo.width = W;
  lienzo.height = H;
  const mascara = document.createElement("canvas");
  mascara.width = W;
  mascara.height = H;
  const ctx = lienzo.getContext("2d");
  const cm = mascara.getContext("2d", { willReadFrequently: true });
  if (!ctx || !cm) return null;

  // 1. Máscara: los renglones tal como los acomodó el navegador.
  cm.font = fuente;
  (cm as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${espacio}px`;
  cm.textBaseline = "alphabetic";
  for (const r of renglones) cm.fillText(r.texto, r.x, r.base);
  const px = cm.getImageData(0, 0, W, H).data;
  const m = new Uint8Array(W * H);
  let area = 0;
  for (let i = 0; i < W * H; i++) if (px[i * 4 + 3]! > 127) { m[i] = 1; area++; }
  if (area === 0) return null;

  // 2. Forma de almohadón y luz.
  const R = tam * 0.11;
  const d = suavizar(distancia(m, W, H), m, W, H, Math.round(R / 8));
  // La pendiente se mide con un paso proporcional a la letra: con ±1 px, en la cifra gigante, salía ruido.
  const paso = Math.max(1, Math.round(R / 10));
  const alto = (i: number) => { const t = Math.min(d[i]! / R, 1); return Math.sqrt(1 - (1 - t) * (1 - t)); };
  const L = [-0.55, -0.65, 0.52];
  const ln = Math.hypot(L[0]!, L[1]!, L[2]!);
  const [lx, ly, lz] = [L[0]! / ln, L[1]! / ln, L[2]! / ln];

  // Sombra y base oscura sombreada (tapa los huecos entre hebras).
  ctx.save();
  ctx.filter = `blur(${tam * 0.03}px)`;
  ctx.globalAlpha = 0.6;
  ctx.drawImage(mascara, 0, tam * 0.04);
  ctx.restore();
  const base = cm.getImageData(0, 0, W, H);
  for (let i = 0; i < W * H; i++) if (m[i]) {
    const k = 0.25 + 0.6 * alto(i);
    base.data[i * 4] = OSCURO[0] + (COLOR[0] - OSCURO[0]) * k;
    base.data[i * 4 + 1] = OSCURO[1] + (COLOR[1] - OSCURO[1]) * k;
    base.data[i * 4 + 2] = OSCURO[2] + (COLOR[2] - OSCURO[2]) * k;
  }
  cm.putImageData(base, 0, 0);
  ctx.drawImage(mascara, 0, 0);

  // 3. Hebras con semilla, agrupadas por tono: raíz (cuerpo) y punta (más clara y algo transparente).
  const escala = tam / 300;
  const largo = LARGO_300 * escala;
  const grosor = Math.max(0.8, GROSOR_300 * escala);
  const total = Math.min(Math.round(area * (COBERTURA / (largo * grosor))), 160000);
  const r = rng(semilla), peine = ruido2(semilla + 1);
  const cuerpos: Path2D[] = Array.from({ length: TONOS }, () => new Path2D());
  const puntas: Path2D[] = Array.from({ length: TONOS }, () => new Path2D());
  let hechas = 0, intentos = 0;
  while (hechas < total && intentos < total * 6) {
    intentos++;
    const x = r() * W, y = r() * H, i = (y | 0) * W + (x | 0);
    if (!m[i]) continue;
    hechas++;
    const h = alto(i);
    const ix = Math.min(paso, x | 0, W - 1 - (x | 0)), iy = Math.min(paso, y | 0, H - 1 - (y | 0));
    const hx = ix ? (alto(i + ix) - alto(i - ix)) / (2 * ix) * 2 : 0, hy = iy ? (alto(i + iy * W) - alto(i - iy * W)) / (2 * iy) * 2 : 0;
    let nx = -hx * R * 0.5, ny = -hy * R * 0.5, nz = 1;
    const nn = Math.hypot(nx, ny, nz);
    nx /= nn; ny /= nn; nz /= nn;
    const luz = Math.max(0, nx * lx + ny * ly + nz * lz);
    // En el borde, hacia afuera (sobresale); adentro, peinada por el ruido con caída hacia abajo.
    const ang = peine(x / (60 * escala), y / (60 * escala)) * Math.PI * 2;
    const afuera = 1 - h, on = Math.hypot(hx, hy) || 1;
    let dx = Math.cos(ang) * 0.6 * (1 - afuera) - (hx / on) * afuera * 1.1;
    let dy = (Math.sin(ang) * 0.6 + 0.5) * (1 - afuera) - (hy / on) * afuera * 1.1;
    const dn = Math.hypot(dx, dy) || 1;
    dx /= dn; dy /= dn;
    const len = largo * (0.6 + r() * 0.8) * (0.85 + 0.25 * afuera);
    const curva = (r() - 0.5) * 0.9;
    const ex = x + dx * len, ey = y + dy * len;
    const cx = (x + ex) / 2 - dy * len * curva, cy = (y + ey) / 2 + dx * len * curva;
    const sombra = 0.12 + 0.95 * Math.pow(luz, 1.3) * (0.45 + 0.55 * h);
    const tono = Math.min(TONOS - 1, Math.max(0, Math.floor(Math.min(1, sombra) * TONOS)));
    // Cuerpo: hasta el 60 % de la hebra; punta: el resto, sobre la misma curva (De Casteljau).
    const t = 0.6, mx = x + (cx - x) * t, my = y + (cy - y) * t, nx2 = cx + (ex - cx) * t, ny2 = cy + (ey - cy) * t;
    const px2 = mx + (nx2 - mx) * t, py2 = my + (ny2 - my) * t;
    cuerpos[tono]!.moveTo(x, y);
    cuerpos[tono]!.quadraticCurveTo(mx, my, px2, py2);
    puntas[tono]!.moveTo(px2, py2);
    puntas[tono]!.quadraticCurveTo(nx2, ny2, ex, ey);
  }
  ctx.lineCap = "round";
  for (let k = 0; k < TONOS; k++) {
    const s = (k + 0.5) / TONOS;
    ctx.lineWidth = grosor;
    ctx.strokeStyle = mezcla(OSCURO, COLOR, Math.min(1, s * 0.9));
    ctx.stroke(cuerpos[k]!);
    ctx.lineWidth = grosor * 0.85;
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = mezcla(COLOR, CLARO, Math.min(1, Math.max(0, s - 0.35) * 1.4));
    ctx.stroke(puntas[k]!);
    ctx.globalAlpha = 1;
  }
  return lienzo;
}

/** Renglones del div tal como los acomodó el navegador, en px del div (unidades del SVG). */
function leerRenglones(div: HTMLElement, escalaPantalla: number): { texto: string; izq: number; arriba: number }[] {
  const nodo = div.firstChild;
  if (!nodo || nodo.nodeType !== Node.TEXT_NODE) return [];
  const texto = nodo.textContent ?? "";
  const caja = div.getBoundingClientRect();
  const rango = document.createRange();
  const renglones: { texto: string; izq: number; arriba: number }[] = [];
  for (let i = 0; i < texto.length; i++) {
    rango.setStart(nodo, i);
    rango.setEnd(nodo, i + 1);
    const r = rango.getClientRects()[0];
    if (!r) continue;
    const arriba = (r.top - caja.top) / escalaPantalla, izq = (r.left - caja.left) / escalaPantalla;
    const ultimo = renglones[renglones.length - 1];
    if (ultimo && Math.abs(ultimo.arriba - arriba) < 2) ultimo.texto += texto[i];
    else renglones.push({ texto: texto[i]!, izq, arriba });
  }
  return renglones.map((r) => ({ ...r, texto: r.texto.replace(/\s+$/, "") })).filter((r) => r.texto.trim() !== "");
}

const cache = new Map<string, Lamina>();

/**
 * Cuántas veces el tamaño de la letra se dibuja, según qué tan chica se ve (`escala` = px de pantalla por px del diseño).
 * A tamaño real (la descarga y el MP4), siempre al doble: con hebras de menos de un píxel el pelo se ve granulado. Una
 * muestra chica igual queda dibujada a más del doble de lo que ocupa: las diez miniaturas del Reel a tamaño completo
 * congelaban la página más de 3 s la primera vez (2027-01-01).
 */
export const detalleDe = (escala: number): number => (escala < 0.2 ? 0.5 : escala < 0.45 ? 1 : 2);

let cola: Promise<void> = Promise.resolve();
/** Una lámina por vez, soltando la página entre una y otra: así un toque entra aunque falten varias. */
export function enTurno(dibujar: () => void): Promise<void> {
  cola = cola.then(() => new Promise<void>((seguir) => setTimeout(() => {
    try {
      dibujar();
    } finally {
      seguir();
    }
  }, 0)));
  return cola;
}

/**
 * Calcula (o saca de la caché) la lámina de hebras de un div ya ajustado. `escala`: a qué tamaño se ve el diseño, si lo
 * medido en pantalla no sirve (en el Reel el título puede estar a mitad de un zoom).
 */
export function laminaDe(div: HTMLElement, pelaje: keyof typeof PELAJES = "magenta", escala?: number): Lamina | null {
  const escalaPantalla = div.getBoundingClientRect().width / (div.offsetWidth || 1);
  if (!Number.isFinite(escalaPantalla) || escalaPantalla <= 0) return null;
  const estilo = getComputedStyle(div);
  const tamCss = parseFloat(estilo.fontSize);
  const espacioCss = parseFloat(estilo.letterSpacing) || 0;
  const renglones = leerRenglones(div, escalaPantalla);
  if (renglones.length === 0 || !tamCss) return null;
  const mayus = estilo.textTransform === "uppercase";
  const textos = renglones.map((r) => (mayus ? r.texto.toLocaleUpperCase() : r.texto));
  const res = detalleDe((escala ?? escalaPantalla) * Math.max(1, globalThis.devicePixelRatio || 1));
  const clave = `${textos.join("\n")}|${tamCss}|${espacioCss}|${div.offsetWidth}|${res}|${pelaje}`;
  const guardada = cache.get(clave);
  if (guardada) return guardada;

  // Medidas en px del canvas: el pelo sobresale, así que se deja margen alrededor de los renglones.
  const margen = Math.ceil(tamCss * 0.12);
  const ctxMedida = document.createElement("canvas").getContext("2d");
  if (!ctxMedida) return null;
  const fuenteCss = `${estilo.fontWeight} ${tamCss}px ${estilo.fontFamily}`;
  ctxMedida.font = fuenteCss;
  const ascenso = ctxMedida.measureText("H").fontBoundingBoxAscent || tamCss * 0.95;
  const x0 = Math.min(...renglones.map((r) => r.izq)) - margen;
  const y0 = Math.min(...renglones.map((r) => r.arriba)) - margen;
  const ancho = Math.max(...renglones.map((r, i) => r.izq + ctxMedida.measureText(textos[i]!).width + espacioCss * textos[i]!.length)) + margen - x0;
  const alto = Math.max(...renglones.map((r) => r.arriba)) + tamCss * 1.3 + margen - y0;
  const f = Math.min(res, LADO_MAX / Math.max(ancho, alto));
  const W = Math.ceil(ancho * f), H = Math.ceil(alto * f);
  const lienzo = dibujarHebras(
    renglones.map((r, i) => ({ texto: textos[i]!, x: (r.izq - x0) * f, base: (r.arriba - y0 + ascenso) * f })),
    W, H, `${estilo.fontWeight} ${tamCss * f}px ${estilo.fontFamily}`, tamCss * f, espacioCss * f, semillaDe(textos.join(" ")), PELAJES[pelaje],
  );
  if (!lienzo) return null;
  const lamina = { url: lienzo.toDataURL("image/png"), x: x0, y: y0, ancho, alto };
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  cache.set(clave, lamina);
  return lamina;
}

/** Viste con hebras los títulos con Peluche de un slide ya pintado. Si algo falla, queda el filtro SVG. */
/**
 * El color que está justo detrás del título: la figura del SVG que queda debajo del centro de la caja (en Manga, la
 * explosión cian detrás de la portada). Si no se puede leer, el `<rect id="fondo">` del slide.
 */
function colorDetras(div: HTMLElement): string | null {
  const caja = div.closest("foreignObject");
  const r = div.getBoundingClientRect();
  if (caja && r.width > 0 && typeof document.elementsFromPoint === "function") {
    for (const el of document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2)) {
      if (caja.contains(el) || !(el instanceof SVGGraphicsElement) || el instanceof SVGSVGElement || el instanceof SVGGElement) continue;
      const fill = getComputedStyle(el).fill;
      if (leerColor(fill)) return fill;
    }
  }
  return div.closest("svg")?.querySelector("#fondo")?.getAttribute("fill") ?? null;
}

export function vestirPeluche(slide: ParentNode): void {
  for (const div of Array.from(slide.querySelectorAll<HTMLElement>(".efecto-peluche"))) {
    quitarPeluche(div);
    const pelaje = pelajePara(colorDetras(div));
    let lamina: Lamina | null = null;
    try {
      lamina = laminaDe(div, pelaje);
    } catch {
      lamina = null;
    }
    if (!lamina) continue;
    const img = document.createElementNS("http://www.w3.org/1999/xhtml", "img") as HTMLImageElement;
    img.className = "hebras";
    img.alt = "";
    img.setAttribute("aria-hidden", "true");
    img.src = lamina.url;
    img.style.cssText = `position:absolute;left:${lamina.x}px;top:${lamina.y}px;width:${lamina.ancho}px;height:${lamina.alto}px;max-width:none;pointer-events:none;z-index:1;`;
    div.append(img);
    div.classList.add("con-hebras");
  }
}

/** Saca las hebras (al reescribir el texto, como en la escritura en vivo): vuelve el filtro de respaldo. */
export function quitarPeluche(div: HTMLElement): void {
  div.classList.remove("con-hebras");
  for (const img of Array.from(div.querySelectorAll(".hebras"))) img.remove();
}
