/**
 * firma.ts — E4-2 · La firma de la persona en la imagen: su logo (un círculo, ya listo desde el servidor), el nombre de
 * su marca y su @usuario. Sale de `run_iniciada.marca`, nunca del LLM, y la dibuja el código con la misma regla para
 * los 9 diseños:
 *  - carrusel: en el último slide (el de la fuente), abajo a la izquierda, al lado del sello;
 *  - póster: a la derecha del pie. Los textos de la fuente ceden ese ancho; si el autor es muy largo, queda solo el logo.
 */
import type { Estado, FirmaMarca } from "../timeline/types.ts";
import { textoCampoCalculado } from "./camposCalculados.ts";

const SVG_NS = "http://www.w3.org/2000/svg";
const CLARO = "#FFFFFF";
const TINTA = "#0B0B10";
/** Ancho de una letra Inter negrita respecto de su tamaño: por arriba, para que el texto entre siempre. */
const ANCHO_LETRA = 0.62;

const CARRUSEL = { ancho: 440, logoY: 846, lado: 132, texto: 1022, nombre: 40, usuario: 32 };
const POSTER = { derecha: 986, lado: 84, ancho: 300, nombre: 26, usuario: 23 };
const CAMPOS_PIE = ["fuente_atribucion", "fuente_licencia", "sello_revision"] as const;
/** Letras que entran en el pie del póster con la firma completa al lado (a 20 px, el mínimo de esos campos). */
const LETRAS_PIE = 40;

/** Blanco o tinta: el que más contrasta con el fondo (WCAG). */
export function tintaSobre(fondo: string): string {
  const hex = /^#([0-9a-f]{6})$/i.exec(fondo.trim())?.[1];
  if (!hex) return CLARO;
  const [r, g, b] = [0, 2, 4].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const luz = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luz + 0.05) >= (luz + 0.05) / 0.053 ? CLARO : TINTA;
}

/** El tamaño más grande, hasta `tope`, con el que el texto entra en `ancho`. */
const tamanoPara = (texto: string, ancho: number, tope: number) => Math.min(tope, Math.floor(ancho / (texto.length * ANCHO_LETRA)));

function crear(nombre: string, atributos: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(SVG_NS, nombre);
  for (const [clave, valor] of Object.entries(atributos)) el.setAttribute(clave, String(valor));
  return el;
}

function texto(contenido: string, atributos: Record<string, string | number>): SVGElement {
  const el = crear("text", { "font-family": "Inter, sans-serif", "font-weight": 700, ...atributos });
  el.textContent = contenido;
  return el;
}

/** El logo, con las mismas marcas que las fotos: la exportación espera a que cargue. */
function logo(url: string, x: number, y: number, lado: number): SVGElement {
  const img = crear("image", { x, y, width: lado, height: lado, "data-ref": url, "aria-label": "Logo" });
  img.addEventListener("load", () => img.setAttribute("data-cargada", "true"), { once: true });
  img.addEventListener("error", () => img.setAttribute("data-error", "true"), { once: true });
  img.setAttribute("href", url);
  return img;
}

/** Nombre y @usuario; si son lo mismo («luna» y @luna), solo el @usuario. */
function renglones(m: FirmaMarca): { texto: string; principal: boolean }[] {
  const igual = (m.nombre ?? "").toLowerCase().replace(/\s/g, "") === m.usuario;
  return [
    ...(m.nombre && !igual ? [{ texto: m.nombre, principal: true }] : []),
    ...(m.usuario ? [{ texto: `@${m.usuario}`, principal: !m.nombre || igual }] : []),
  ];
}

function enCarrusel(slide: Element, m: FirmaMarca, url: string | null, tinta: string): SVGElement[] {
  const c = CARRUSEL;
  const lineas = renglones(m);
  const x = Number(slide.querySelector('[data-campo="{{fuente_atribucion}}"]')?.getAttribute("x") ?? 80); // en línea con el crédito
  // Sin logo, los renglones ocupan su lugar.
  let y = url ? c.texto : c.logoY + 90;
  return [
    ...(url ? [logo(url, x, c.logoY, c.lado)] : []),
    ...lineas.map((l) => {
      const tamano = tamanoPara(l.texto, c.ancho, l.principal ? c.nombre : c.usuario);
      const el = texto(l.texto, { x, y, "font-size": tamano, fill: tinta, "font-weight": l.principal ? 800 : 600 });
      y += 42;
      return el;
    }),
  ];
}

/** Cuánto del pie ocupa la firma del póster: completa, solo el logo o nada. */
function modoPoster(estado: Estado, m: FirmaMarca, url: string | null): "completa" | "logo" | "nada" {
  const largo = Math.max(...CAMPOS_PIE.map((c) => (estado.lienzo?.textos[1]?.[c] ?? textoCampoCalculado(estado, c) ?? "").length));
  if (largo <= LETRAS_PIE && renglones(m).length > 0) return "completa";
  return url ? "logo" : "nada";
}

function enPoster(slide: Element, m: FirmaMarca, url: string | null, modo: "completa" | "logo"): SVGElement[] {
  const p = POSTER;
  const campo = (nombre: string) => slide.querySelector(`[data-campo="{{${nombre}}}"]`);
  const arriba = Number(campo("fuente_atribucion")?.getAttribute("y") ?? 1164);
  const abajo = Number(campo("sello_revision")?.getAttribute("y") ?? 1232) + 32;
  const centro = (arriba + abajo) / 2;
  const derecha = url ? p.derecha - p.lado - 16 : p.derecha;
  const lineas = modo === "completa" ? renglones(m) : [];
  let y = centro + (lineas.length > 1 ? -6 : 9);
  return [
    ...(url ? [logo(url, p.derecha - p.lado, centro - p.lado / 2, p.lado)] : []),
    ...lineas.map((l) => {
      const tamano = tamanoPara(l.texto, p.ancho, l.principal ? p.nombre : p.usuario);
      const el = texto(l.texto, { x: derecha, y, "text-anchor": "end", "font-size": tamano, fill: CLARO, "font-weight": l.principal ? 800 : 600 });
      y += 32;
      return el;
    }),
  ];
}

/** El pie cede ancho a la firma (o lo recupera): siempre desde el ancho de la plantilla. */
function anchoDelPie(slide: Element, hasta: number | null): void {
  for (const nombre of CAMPOS_PIE) {
    const caja = slide.querySelector(`[data-campo="{{${nombre}}}"]`);
    if (!caja) continue;
    if (!caja.hasAttribute("data-base-width")) caja.setAttribute("data-base-width", caja.getAttribute("width") ?? "");
    const base = Number(caja.getAttribute("data-base-width"));
    caja.setAttribute("width", String(hasta === null ? base : Math.min(base, hasta - Number(caja.getAttribute("x")))));
  }
}

/** Dibuja (o quita) la firma en el slide que se está mostrando. Idempotente: con la misma firma no se vuelve a cargar. */
export function firmar(raiz: ParentNode, slide: Element, estado: Estado): void {
  const esUltimo = slide === Array.from(raiz.querySelectorAll("g.slide")).at(-1);
  if (!esUltimo) return;
  const marca = estado.run?.marca;
  const poster = estado.run?.pieza === "poster";
  const url = marca?.logo && estado.runId
    ? `/api/runs/${encodeURIComponent(estado.runId)}/imagenes/${encodeURIComponent(marca.logo)}` : null;
  const modo = !marca ? "nada" : poster ? modoPoster(estado, marca, url) : "completa";
  if (poster) {
    anchoDelPie(slide, modo === "nada" ? null : modo === "logo" ? POSTER.derecha - POSTER.lado - 16
      : POSTER.derecha - (url ? POSTER.lado + 16 : 0) - POSTER.ancho - 12);
  }
  for (const adorno of Array.from(slide.querySelectorAll<SVGElement>('[data-cede-a="firma"]'))) {
    adorno.style.display = modo === "nada" ? "" : "none";
  }
  const tinta = tintaSobre(raiz.querySelector("#fondo")?.getAttribute("fill") ?? "");
  const clave = JSON.stringify([modo, marca, url, tinta]);
  const previa = slide.querySelector(".firma-marca");
  if (previa?.getAttribute("data-firma") === clave) return;
  previa?.remove();
  if (!marca || modo === "nada") return;
  const grupo = crear("g", { class: "firma-marca", "data-firma": clave });
  grupo.append(...(poster ? enPoster(slide, marca, url, modo) : enCarrusel(slide, marca, url, tinta)));
  slide.append(grupo);
}
