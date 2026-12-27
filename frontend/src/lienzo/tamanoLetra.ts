/**
 * tamanoLetra.ts — TL1 y TL2 · El tamaño de letra que eligió la persona (pequeña, mediana, grande), en todas las plantillas.
 *
 * Corre después del ajuste de siempre (`ajustarTexto`), sobre el slide activo: la mediana es ese resultado, sin tocar.
 *   · pequeña: achica el título y un poco el texto; las cajas no se mueven, queda más aire.
 *   · grande: el título busca la medida de su letra (`LETRAS`) y empuja al texto de abajo dentro del espacio de los dos.
 *     Si hay foto, ella cede hasta un cuarto de su alto. Si no entra, cede primero el texto y después el título, hasta el
 *     tamaño de siempre. Nunca parte una palabra ni pisa la foto, el progreso o los adornos.
 * Los títulos de los slides 2 a 5 usan la misma medida: la que le entra a todos (con un margen, para que un título
 * larguísimo no achique a los demás). Las fuentes (slide 6) y los moldes (cifra gigante…) no cambian.
 */
import { crearMedidorDOM } from "./medidorDOM.ts";
import { ponerTexto } from "./efectos.ts";
import type { Medidor } from "./ajusteTexto.ts";
import type { EfectoTexto, TamanoLetra } from "../timeline/types.ts";

interface Letra {
  /** Medida buscada en grande, en px del lienzo de 1080: portada y slides 2 a 5. */
  readonly grande: readonly [number, number];
  /** Escala en pequeña: un material con brillo o pelo deja de leerse si se achica mucho. */
  readonly pequena: number;
  /** Cuánto sobresale el efecto de la letra (sombra, halo, pelo), en em: aire extra hasta lo que sigue. */
  readonly sobresale: number;
  /** Interlínea mínima, en em: el pelo y el volumen necesitan renglones más separados. */
  readonly interlinea: number;
  /** Cuánto corre a la derecha la copia de la letra que dibuja el efecto (efectos.ts), en em: no es texto que se sale. */
  readonly copia?: number;
}

// La letra del diseño sin efecto: Bebas (Manga, Collage) es angosta y aguanta más tamaño que Inter (los demás).
const ANGOSTA: Letra = { grande: [170, 108], pequena: 0.8, sobresale: 0.03, interlinea: 0.9 };
const ANCHA: Letra = { grande: [146, 92], pequena: 0.78, sobresale: 0, interlinea: 1 };

/** Una medida por efecto. Todos dibujan en Bebas menos Inflado, Peluche y Gelatina (Fredoka, redonda y ancha). */
export const LETRAS: Readonly<Record<EfectoTexto, Letra>> = {
  marcador: { grande: [156, 100], pequena: 0.8, sobresale: 0.06, interlinea: 0.96 },
  bloque3d: { grande: [160, 102], pequena: 0.82, sobresale: 0.13, interlinea: 0.98 },
  corte: { grande: [172, 110], pequena: 0.82, sobresale: 0.02, interlinea: 0.9, copia: 0.03 },
  trama: { grande: [172, 110], pequena: 0.84, sobresale: 0.05, interlinea: 0.92, copia: 0.05 },
  holografico: { grande: [166, 106], pequena: 0.82, sobresale: 0.08, interlinea: 0.94 },
  globo: { grande: [150, 98], pequena: 0.84, sobresale: 0.1, interlinea: 1 },
  aurora: { grande: [166, 106], pequena: 0.82, sobresale: 0.08, interlinea: 0.94 },
  neon: { grande: [160, 102], pequena: 0.84, sobresale: 0.14, interlinea: 0.98 },
  purpurina: { grande: [166, 106], pequena: 0.84, sobresale: 0.08, interlinea: 0.94 },
  galaxia: { grande: [166, 106], pequena: 0.84, sobresale: 0.1, interlinea: 0.94 },
  lava: { grande: [166, 106], pequena: 0.84, sobresale: 0.1, interlinea: 0.94 },
  liquido: { grande: [166, 106], pequena: 0.84, sobresale: 0.08, interlinea: 0.94 },
  inflado: { grande: [138, 90], pequena: 0.86, sobresale: 0.1, interlinea: 1.02 },
  peluche: { grande: [126, 84], pequena: 0.9, sobresale: 0.14, interlinea: 1.08 },
  gelatina: { grande: [138, 90], pequena: 0.86, sobresale: 0.1, interlinea: 1.02 },
  eclipse: { grande: [160, 102], pequena: 0.84, sobresale: 0.14, interlinea: 0.98 },
};

const TEXTO_PEQUENO = 0.94;
const TEXTOS_GRANDES = [1.18, 1.1, 1];
const PASO_PX = 4;
const LINEAS_MAX_GRANDE = 4;
const PALABRA_LARGA = 6;
const AIRE = 24; // entre el título (o el texto) y lo que lo sigue
const CEDE_LA_FOTO = [0, 0.12, 0.25]; // parte de su alto que la foto puede dejarle al texto
const INTERIORES = [2, 3, 4, 5];
const PAREJOS = 0.88; // un título no baja de esta parte de su medida por culpa de otro slide
const LUGAR_ABAJO = 140; // sin foto, el texto de un slide interior puede bajar esto…
const LUGAR_ANTES_DE_FORMA = 30; // …o solo esto si abajo hay una figura de la plantilla (Cápsula)
const TOPE_ABAJO = 1080; // …sin acercarse al progreso
const TOPE_PROGRESO = 1200; // ningún texto agrandado baja de acá: la barra empieza en 1240
const SIGUE_AL_TITULO = ["cuerpo", "subtitulo", "cta"];

interface Campo {
  readonly el: SVGElement;
  readonly div: HTMLElement;
  readonly texto: string;
  readonly y: number;
  readonly alto: number;
  readonly fuente: number;
  readonly linea: number;
  readonly medir: Medidor;
}

interface Foto {
  readonly formas: readonly Element[];
  readonly y: number;
  readonly alto: number;
}

interface Lamina {
  readonly titulo: Campo;
  readonly texto: Campo | null;
  readonly foto: Foto | null;
  readonly fotoArriba: boolean;
  readonly anclas: readonly Element[];
  /** Cuánto empieza la caja del texto antes que el texto. */
  readonly caja: number;
  readonly pegado: boolean;
  readonly separacion: number;
  readonly fondo: number;
  readonly letra: Letra;
}

interface Plan {
  readonly fuente: number;
  readonly linea: number;
  readonly yTitulo: number;
  readonly altoTitulo: number;
  readonly escalaTexto: number;
  readonly yTexto: number;
  readonly altoTexto: number;
  readonly cede: number;
}

export type FabricaDeMedidor = (div: HTMLElement) => Medidor;
const num = (el: Element, atributo: string) => Number(el.getAttribute(atributo) ?? Number.NaN);

/** La letra del título: la de su efecto o, sin efecto, la del diseño. */
export function letraDe(div: HTMLElement): Letra {
  const efecto = /\befecto-([a-z0-9]+)/.exec(div.getAttribute("class") ?? "")?.[1] as EfectoTexto | undefined;
  if (efecto && LETRAS[efecto]) return LETRAS[efecto];
  return /^\W*bebas/i.test(getComputedStyle(div).fontFamily) ? ANGOSTA : ANCHA;
}

function campoDe(slide: ParentNode, nombre: string, fabrica: FabricaDeMedidor, activo: boolean): Campo | null {
  const el = Array.from(slide.querySelectorAll<SVGElement>(`foreignObject[data-campo="{{${nombre}}}"]`))
    .find((e) => e.style.display !== "none" && e.closest("[data-molde-activo], .molde") === null);
  const div = el?.querySelector<HTMLElement>("div");
  if (!el || !div) return null;
  // Un slide que no está a la vista no pasó por el ajuste: vale la medida de su plantilla.
  const base = (dato: string | undefined, estilo: string) =>
    !activo && dato !== undefined ? Math.floor(Number(dato) * Number(div.dataset.factor ?? 1)) : parseFloat(estilo);
  const campo = {
    el, div, texto: (div.dataset.texto || div.textContent || "").trim(), y: num(el, "y"), alto: num(el, "height"),
    fuente: base(div.dataset.baseFuente, div.style.fontSize), linea: base(div.dataset.baseLh, div.style.lineHeight),
    medir: fabrica(div),
  };
  return campo.texto !== "" && [campo.y, campo.alto, campo.fuente, campo.linea].every(Number.isFinite) ? campo : null;
}

function fotoDe(raiz: ParentNode, slide: ParentNode): Foto | null {
  for (const grupo of Array.from(slide.querySelectorAll<SVGElement>('[data-campo^="{{imagen_"]'))) {
    const imagen = grupo.querySelector("image");
    const [y, alto] = imagen ? [num(imagen, "y"), num(imagen, "height")] : [Number.NaN, Number.NaN];
    if (grupo.style.display === "none" || !Number.isFinite(y) || !Number.isFinite(alto)) continue;
    // Solo un hueco rectangular se puede acortar: las píldoras y arcos (Cápsula) son parte del dibujo.
    const recorte = /url\(#([^)]+)\)/.exec(grupo.querySelector("[clip-path]")?.getAttribute("clip-path") ?? "")?.[1];
    const forma = recorte ? raiz.querySelector(`[id="${recorte}"] rect`) : null;
    if (grupo.querySelector(".hueco-forma") || (recorte && !forma)) return null;
    const anclas = Array.from(slide.querySelectorAll(`[data-ancla="${grupo.getAttribute("data-campo")}"]`));
    return { formas: [...Array.from(grupo.querySelectorAll("rect, image")), ...(forma ? [forma] : []), ...anclas], y, alto };
  }
  return null;
}

function laminaDe(raiz: ParentNode, slide: ParentNode, numero: number, fabrica: FabricaDeMedidor, activo: boolean): Lamina | null {
  const titulo = campoDe(slide, "titulo", fabrica, activo);
  // Un desborde ya se avisa con su marco: no se esconde cambiando el tamaño.
  if (!titulo || (activo && titulo.div.dataset.estado === "desborda")) return null;
  const debajo = SIGUE_AL_TITULO.map((n) => campoDe(slide, n, fabrica, activo)).find((c) => c !== null && c.y > titulo.y) ?? null;
  const texto = activo && debajo?.div.dataset.estado === "desborda" ? null : debajo;
  const anclas = texto ? Array.from(slide.querySelectorAll(`[data-ancla="${texto.el.getAttribute("data-campo")}"]`)) : [];
  const pegado = texto?.el.getAttribute("data-sigue") === "titulo";
  const encontrada = fotoDe(raiz, slide);
  const abajoTexto = texto ? texto.y + texto.alto : titulo.y + titulo.alto;
  // La foto cuenta si está pegada al texto; una que está lejos (Geométrica, Cápsula) no le quita lugar.
  const fotoArriba = encontrada !== null && encontrada.y + encontrada.alto <= titulo.y + 1 && titulo.y - encontrada.y - encontrada.alto < 60;
  const fotoAbajo = encontrada !== null && encontrada.y >= abajoTexto - 1 && encontrada.y - abajoTexto < 90;
  // Un texto pegado al título subió para seguirlo: su fondo es el de la plantilla, que es fijo.
  const yFija = texto && pegado ? Math.max(texto.y, num(texto.el, "data-y-base") || 0, num(texto.el, "data-base-y") || 0) : texto?.y ?? 0;
  let fondo = texto ? yFija + texto.alto : abajoTexto;
  if (texto && !pegado && encontrada === null && INTERIORES.includes(numero)) {
    const lugar = slide.querySelector(".zona-foto") ? LUGAR_ANTES_DE_FORMA : LUGAR_ABAJO;
    fondo = Math.max(fondo, Math.min(fondo + lugar, TOPE_ABAJO));
  }
  fondo = Math.min(fondo, TOPE_PROGRESO);
  return {
    titulo, texto, anclas, pegado, fondo, fotoArriba,
    foto: fotoArriba || fotoAbajo ? encontrada : null,
    caja: Math.max(0, ...anclas.map((a) => (texto ? texto.y - num(a, "y") : 0)).filter(Number.isFinite)),
    separacion: texto && pegado ? Number(texto.el.getAttribute("data-separacion") ?? 32) : 0,
    letra: letraDe(titulo.div),
  };
}

const interlineaDe = (l: Lamina, fuente: number) => Math.round(fuente * Math.max(l.titulo.linea / l.titulo.fuente, l.letra.interlinea));

/** Alto del texto con esa medida, o null si no entra en `lineasMax` renglones o si alguna palabra se parte o se sale. */
function altoCon(c: Campo, fuente: number, linea: number, lineasMax: number, cuidarPalabras = true): number | null {
  const copia = Math.ceil((letraDe(c.div).copia ?? 0) * fuente);
  const seSale = () => c.div.scrollWidth > c.div.clientWidth + 1 + copia;
  const largas = cuidarPalabras ? c.texto.split(/\s+/).filter((p) => p.length >= PALABRA_LARGA) : [];
  // «CONTROL» / «A» es peor que una letra más chica.
  if (largas.some((p) => c.medir(p, fuente, linea) > 1 || seSale())) return null;
  const lineas = c.medir(c.texto, fuente, linea);
  return lineas > lineasMax || seSale() ? null : lineas * linea;
}

/** Cómo queda el slide con el título a `fuente` px, o null si no entra. */
function planear(l: Lamina, fuente: number): Plan | null {
  const { titulo, texto, foto } = l;
  const linea = interlineaDe(l, fuente);
  const alto = altoCon(titulo, fuente, linea, LINEAS_MAX_GRANDE);
  if (alto === null) return null;
  const aire = Math.round(AIRE + l.letra.sobresale * fuente);
  for (const parte of foto ? CEDE_LA_FOTO : [0]) {
    const cede = foto ? Math.round(foto.alto * parte) : 0;
    const yTitulo = titulo.y - (l.fotoArriba ? cede : 0);
    const fondo = l.fondo + (l.fotoArriba ? 0 : cede);
    if (!texto) {
      if (yTitulo + alto > fondo) continue;
      return { fuente, linea, yTitulo, altoTitulo: Math.max(alto, titulo.alto), escalaTexto: 1, yTexto: 0, altoTexto: 0, cede };
    }
    const yTexto = l.pegado
      ? yTitulo + alto + Math.max(l.separacion, aire)
      : Math.max(l.fotoArriba ? 0 : texto.y, yTitulo + alto + aire + l.caja);
    for (const escalaTexto of TEXTOS_GRANDES) {
      const altoTexto = altoCon(texto, Math.round(texto.fuente * escalaTexto), Math.round(texto.linea * escalaTexto), Infinity, false);
      if (altoTexto === null || yTexto + altoTexto > fondo) continue;
      return {
        fuente, linea, yTitulo, escalaTexto, yTexto, cede,
        altoTitulo: yTexto - l.caja - (l.pegado ? l.separacion : aire) - yTitulo,
        altoTexto: Math.max(altoTexto, Math.min(texto.alto, fondo - yTexto)),
      };
    }
  }
  return null;
}

/** Medida buscada: la de su letra y, si el diseño ya parte de una letra grande, al menos un 25 % más. */
const buscada = (l: Lamina, numero: number) => Math.max(l.letra.grande[numero === 1 ? 0 : 1], Math.round(l.titulo.fuente * 1.25));

/** El plan más grande que entra, bajando desde `desde`; null si ninguno supera la medida de siempre. */
function mayorPlan(l: Lamina, desde: number): Plan | null {
  for (let fuente = desde; fuente > l.titulo.fuente; fuente -= PASO_PX) {
    const plan = planear(l, fuente);
    if (plan) return plan;
  }
  return null;
}

function escribir(c: Campo, fuente: number, linea: number, y: number, alto: number): void {
  ponerTexto(c.div, c.texto);
  c.div.style.fontSize = `${fuente}px`;
  c.div.style.lineHeight = `${linea}px`;
  c.div.style.height = `${alto}px`;
  c.el.setAttribute("y", String(y));
  c.el.setAttribute("height", String(alto));
}

function aplicarPlan(l: Lamina, plan: Plan): void {
  escribir(l.titulo, plan.fuente, plan.linea, plan.yTitulo, plan.altoTitulo);
  if (l.texto) {
    const { texto } = l;
    escribir(texto, Math.round(texto.fuente * plan.escalaTexto), Math.round(texto.linea * plan.escalaTexto), plan.yTexto, plan.altoTexto);
    // La caja y la barra del texto conservan su distancia a él.
    for (const a of l.anclas) {
      a.setAttribute("y", String(num(a, "y") + plan.yTexto - texto.y));
      a.setAttribute("height", String(num(a, "height") + plan.altoTexto - texto.alto));
    }
  }
  if (l.foto && plan.cede > 0) {
    for (const f of l.foto.formas) {
      if (!l.fotoArriba) f.setAttribute("y", String(num(f, "y") + plan.cede));
      f.setAttribute("height", String(num(f, "height") - plan.cede));
    }
  }
}

/** Mide un slide que no está a la vista: se muestra sin pintarse mientras dura `hacer`. */
function sinMostrar<T>(slide: SVGElement, hacer: () => T): T {
  const { display, visibility } = slide.style;
  slide.style.display = "inline";
  slide.style.visibility = "hidden";
  try {
    return hacer();
  } finally {
    slide.style.display = display;
    slide.style.visibility = visibility;
  }
}

/** La medida que le entra a los otros slides interiores (Infinity si ninguno tiene título todavía). */
function medidaDeLosOtros(raiz: ParentNode, numero: number, fabrica: FabricaDeMedidor): number {
  let menor = Infinity;
  for (const n of INTERIORES) {
    const slide = n === numero ? null : raiz.querySelector<SVGElement>(`g.slide[id="slide-${n}"]`);
    if (!slide) continue;
    const medida = sinMostrar(slide, () => {
      const l = laminaDe(raiz, slide, n, fabrica, false);
      if (!l || /\{\{/.test(l.titulo.texto)) return Infinity;
      const fuente = mayorPlan(l, buscada(l, n))?.fuente ?? l.titulo.fuente;
      // Medir escribió en los div: se deja el texto como estaba.
      ponerTexto(l.titulo.div, l.titulo.texto);
      if (l.texto) ponerTexto(l.texto.div, l.texto.texto);
      return fuente;
    });
    menor = Math.min(menor, medida);
  }
  return menor;
}

export function aplicarTamanoLetra(
  raiz: ParentNode, slide: ParentNode, numero: number, tamano: TamanoLetra | undefined,
  fabrica: FabricaDeMedidor = crearMedidorDOM,
): void {
  if ((tamano !== "pequena" && tamano !== "grande") || (numero !== 1 && !INTERIORES.includes(numero))) return;
  const l = laminaDe(raiz, slide, numero, fabrica, true);
  if (!l) return;
  const { titulo, texto } = l;

  if (tamano === "pequena") {
    const fuente = Math.round(titulo.fuente * l.letra.pequena);
    const linea = Math.round(titulo.linea * l.letra.pequena);
    const alto = altoCon(titulo, fuente, linea, Infinity, false) ?? titulo.alto;
    escribir(titulo, fuente, linea, titulo.y, titulo.alto);
    if (texto) {
      escribir(texto, Math.round(texto.fuente * TEXTO_PEQUENO), Math.round(texto.linea * TEXTO_PEQUENO),
        l.pegado ? Math.min(texto.y, titulo.y + alto + l.separacion) : texto.y, texto.alto);
    }
    return;
  }

  let plan = mayorPlan(l, buscada(l, numero));
  if (plan && numero !== 1) {
    const pareja = Math.max(medidaDeLosOtros(raiz, numero, fabrica), Math.round(plan.fuente * PAREJOS), titulo.fuente);
    if (pareja < plan.fuente) plan = planear(l, pareja) ?? mayorPlan(l, pareja) ?? plan;
  }
  if (plan) {
    aplicarPlan(l, plan);
    return;
  }
  // Nada más grande entra: vuelve a lo que dejó el ajuste de siempre (medir cambió los div).
  escribir(titulo, titulo.fuente, titulo.linea, titulo.y, titulo.alto);
  if (texto) escribir(texto, texto.fuente, texto.linea, texto.y, texto.alto);
}
