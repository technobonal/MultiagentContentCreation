/**
 * tamanoLetra.ts — TL1 · El tamaño de letra que eligió la persona (pequeña, mediana, grande), igual en todas las plantillas.
 *
 * Corre después del ajuste de siempre (`ajustarTexto`), sobre el slide activo: la mediana es ese resultado, sin tocar.
 *   · pequeña: achica el título y un poco el texto; las cajas no se mueven, queda más aire.
 *   · grande: el título crece y empuja al texto de abajo DENTRO del espacio que ya ocupaban los dos, así nunca pisa la
 *     foto, el progreso ni los adornos. Si no entra, primero cede el texto y después el título, hasta el tamaño de hoy.
 * Las fuentes (slide 6) y los moldes (cifra gigante, comparación…) tienen su propio diseño y no cambian.
 */
import { crearMedidorDOM } from "./medidorDOM.ts";
import { ponerTexto } from "./efectos.ts";
import type { Medidor } from "./ajusteTexto.ts";
import type { TamanoLetra } from "../timeline/types.ts";

const PEQUENA = { titulo: 0.78, texto: 0.94 };
const GRANDE = { titulo: 1.4, textos: [1.18, 1.1, 1] };
const PASO = 0.05;
const LINEAS_MAX_GRANDE = 4;
const PALABRA_LARGA = 6;
const AIRE = 28; // entre el título y lo que lo sigue (o su caja)
const SLIDES = [1, 2, 3, 4, 5];
const SIGUE_AL_TITULO = ["cuerpo", "subtitulo", "cta"];

interface Campo {
  readonly el: SVGElement;
  readonly div: HTMLElement;
  readonly texto: string;
  readonly y: number;
  readonly alto: number;
  readonly fuente: number;
  readonly linea: number;
}

const num = (el: Element, atributo: string) => Number(el.getAttribute(atributo) ?? Number.NaN);

function campoDe(slide: ParentNode, nombre: string): Campo | null {
  const el = Array.from(slide.querySelectorAll<SVGElement>(`foreignObject[data-campo="{{${nombre}}}"]`))
    .find((e) => e.style.display !== "none" && e.closest("[data-molde-activo], .molde") === null);
  const div = el?.querySelector<HTMLElement>("div");
  if (!el || !div) return null;
  const texto = (div.dataset.texto || div.textContent || "").trim();
  const campo = {
    el, div, texto, y: num(el, "y"), alto: num(el, "height"),
    fuente: parseFloat(div.style.fontSize), linea: parseFloat(div.style.lineHeight),
  };
  return texto !== "" && [campo.y, campo.alto, campo.fuente, campo.linea].every(Number.isFinite) ? campo : null;
}

/** Alto del texto a esa escala, o null si alguna palabra no entra de ancho o pasa de `lineasMax`. */
function altoA(c: Campo, medir: Medidor, escala: number, lineasMax: number): number | null {
  const linea = Math.round(c.linea * escala);
  const fuente = Math.round(c.fuente * escala);
  // Una palabra que se parte en dos renglones («CONTROL» / «A») es peor que una letra más chica.
  const largas = c.texto.split(/\s+/).filter((p) => p.length >= PALABRA_LARGA);
  if (escala > 1 && largas.some((p) => medir(p, fuente, linea) > 1)) return null;
  const lineas = medir(c.texto, fuente, linea);
  if (lineas > lineasMax || c.div.scrollWidth > c.div.clientWidth + 1) return null;
  return lineas * linea;
}

function aplicar(c: Campo, escala: number, y: number, alto: number): void {
  ponerTexto(c.div, c.texto);
  c.div.style.fontSize = `${Math.round(c.fuente * escala)}px`;
  c.div.style.lineHeight = `${Math.round(c.linea * escala)}px`;
  c.div.style.height = `${alto}px`;
  c.el.setAttribute("y", String(y));
  c.el.setAttribute("height", String(alto));
}

export function aplicarTamanoLetra(
  slide: ParentNode, numero: number, tamano: TamanoLetra | undefined,
  fabrica: (div: HTMLElement) => Medidor = crearMedidorDOM,
): void {
  if ((tamano !== "pequena" && tamano !== "grande") || !SLIDES.includes(numero)) return;
  const titulo = campoDe(slide, "titulo");
  // Un desborde ya se avisa con su marco: no se esconde cambiando el tamaño.
  if (!titulo || titulo.div.dataset.estado === "desborda") return;
  const debajo = SIGUE_AL_TITULO.map((n) => campoDe(slide, n)).find((c) => c !== null && c.y > titulo.y) ?? null;
  const texto = debajo?.div.dataset.estado === "desborda" ? null : debajo;
  const medirTitulo = fabrica(titulo.div);
  const medirTexto = texto ? fabrica(texto.div) : null;
  const pegado = texto?.el.getAttribute("data-sigue") === "titulo";
  const separacion = texto && pegado ? Number(texto.el.getAttribute("data-separacion") ?? 32) : 0;

  if (tamano === "pequena") {
    const alto = altoA(titulo, medirTitulo, PEQUENA.titulo, Infinity) ?? titulo.alto;
    aplicar(titulo, PEQUENA.titulo, titulo.y, titulo.alto);
    if (texto) aplicar(texto, PEQUENA.texto, pegado ? Math.min(texto.y, titulo.y + alto + separacion) : texto.y, texto.alto);
    return;
  }

  // Las formas ancladas al texto (su caja, la barra) empiezan antes que él: el título no puede tocarlas.
  const anclas = texto
    ? Array.from(slide.querySelectorAll<SVGElement>(`[data-ancla="${texto.el.getAttribute("data-campo")}"]`))
    : [];
  const caja = Math.max(0, ...anclas.map((a) => (texto ? texto.y - num(a, "y") : 0)).filter(Number.isFinite));
  // Un título apoyado abajo puede tener lugar libre arriba; el fondo es el del texto en la plantilla, que sí es fijo.
  const fondo = texto ? Math.max(texto.y, num(texto.el, "data-base-y") || 0, num(texto.el, "data-y-base") || 0) + texto.alto : titulo.y + titulo.alto;
  const fondoTexto = texto && !pegado ? texto.y + texto.alto : fondo;
  const limite = (c: Campo) => Math.max(LINEAS_MAX_GRANDE, num(c.el, "data-lineas-max") || 0);

  for (let escala = GRANDE.titulo; escala > 1.001; escala -= PASO) {
    const altoTitulo = altoA(titulo, medirTitulo, escala, limite(titulo));
    if (altoTitulo === null) continue;
    if (!texto || !medirTexto) {
      if (altoTitulo > titulo.alto) continue;
      aplicar(titulo, escala, titulo.y, titulo.alto);
      return;
    }
    const y = pegado
      ? titulo.y + altoTitulo + separacion
      : Math.max(texto.y, titulo.y + altoTitulo + AIRE + caja);
    for (const escalaTexto of GRANDE.textos) {
      const altoTexto = altoA(texto, medirTexto, escalaTexto, Infinity);
      if (altoTexto === null || y + altoTexto > fondoTexto) continue;
      aplicar(titulo, escala, titulo.y, Math.max(altoTitulo, Math.min(titulo.alto, y - caja - titulo.y)));
      aplicar(texto, escalaTexto, y, fondoTexto - y);
      for (const a of anclas) {
        const dy = y - texto.y;
        a.setAttribute("y", String(num(a, "y") + dy));
        a.setAttribute("height", String(num(a, "height") - dy));
      }
      return;
    }
  }
  // Nada más grande entra: vuelve a lo que dejó el ajuste de siempre (medir cambió el div).
  aplicar(titulo, 1, titulo.y, titulo.alto);
  if (texto) aplicar(texto, 1, texto.y, texto.alto);
}
