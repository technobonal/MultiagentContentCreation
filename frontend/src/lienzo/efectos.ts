/**
 * efectos.ts — Efectos de texto de las letras grandes (portada, títulos y dato gigante): marcador, bloque 3D, corte y
 * trama. El efecto elegido vale para TODOS los títulos del carrusel: un solo estilo de letra en toda la pieza.
 *
 * El SVG de la plantilla marca qué cajas los aceptan (`data-efecto-texto`), cómo cambia la caja cuando hay efecto
 * (`data-efecto-caja="y:276;alto:336;fuente:124;linea:112;min:76"`) y con qué colores (`--ef-*` en su style, en hex:
 * así cada paleta los tiñe). Acá se aplican antes de dibujar. Todo es CSS sobre el texto ya verificado: el efecto
 * nunca escribe ni cambia una palabra. Las capas extra repiten `data-texto`, que ya mantienen pintarLienzo y la
 * escritura en vivo.
 */
import type { EfectoTexto } from "../timeline/types.ts";

/** `box` y sombras en `em`: el efecto escala con la letra cuando el texto se achica para entrar. */
const pila = (capas: number, paso: number) =>
  Array.from({ length: capas }, (_, i) => `${((i + 1) * paso).toFixed(4)}em ${((i + 1) * paso).toFixed(4)}em 0 var(--ef-sombra)`).join(",");

const CAPA = "content:attr(data-texto);position:absolute;inset:0;display:block;align-content:inherit;pointer-events:none;";

export const CSS_EFECTOS = `
.plantilla-svg .efecto { overflow:visible; position:relative; isolation:isolate; color:var(--ef-tinta) !important; }
.plantilla-svg .impacto { font-family:"Bebas Neue", Impact, sans-serif; font-weight:400; text-transform:uppercase; text-wrap:balance; }
.plantilla-svg .efecto::before, .plantilla-svg .efecto::after { ${CAPA} background:none; -webkit-mask-image:none; mask-image:none; }
.plantilla-svg .efecto-marcador::before, .plantilla-svg .efecto-marcador::after, .plantilla-svg .efecto-bloque3d::before, .plantilla-svg .efecto-bloque3d::after, .plantilla-svg .efecto-trama::after { content:none; }
.plantilla-svg .marca-efecto { position:relative; display:inline-block; isolation:isolate; color:var(--ef-sobre); padding:0 .05em; margin:0 .08em; }
.plantilla-svg .marca-efecto::before { content:""; position:absolute; inset:.03em -.02em .07em; z-index:-1; background:var(--ef-acento); transform:rotate(-1.4deg);
  clip-path:polygon(1% 16%,13% 5%,34% 10%,57% 2%,80% 7%,99% 1%,97% 24%,100% 47%,98% 71%,100% 93%,78% 97%,52% 91%,29% 99%,8% 94%,0 97%,2% 66%,0 41%); }
.plantilla-svg .efecto-bloque3d { text-shadow:${pila(14, 0.0095)}; }
.plantilla-svg .numero.efecto-bloque3d { text-shadow:${pila(48, 0.0014)}; }
.plantilla-svg .efecto-corte { color:transparent !important; text-shadow:none; }
.plantilla-svg .efecto-corte::before { color:var(--ef-tinta); transform:translateX(-.03em);
  -webkit-mask-image:repeating-linear-gradient(180deg,#000 0 .5lh,transparent .5lh 1lh); mask-image:repeating-linear-gradient(180deg,#000 0 .5lh,transparent .5lh 1lh); }
.plantilla-svg .efecto-corte::after { color:var(--ef-corte); -webkit-text-fill-color:currentColor; transform:translateX(.03em);
  -webkit-mask-image:repeating-linear-gradient(180deg,transparent 0 .5lh,#000 .5lh 1lh); mask-image:repeating-linear-gradient(180deg,transparent 0 .5lh,#000 .5lh 1lh); }
.plantilla-svg .efecto-corte.desde-abajo::before { -webkit-mask-image:repeating-linear-gradient(0deg,transparent 0 .5lh,#000 .5lh 1lh); mask-image:repeating-linear-gradient(0deg,transparent 0 .5lh,#000 .5lh 1lh); }
.plantilla-svg .efecto-corte.desde-abajo::after { -webkit-mask-image:repeating-linear-gradient(0deg,#000 0 .5lh,transparent .5lh 1lh); mask-image:repeating-linear-gradient(0deg,#000 0 .5lh,transparent .5lh 1lh); }
.plantilla-svg .efecto-trama { text-shadow:none; background:radial-gradient(circle,var(--ef-sombra) 28%,transparent 31%) 0 0/.075em .075em, var(--ef-tinta);
  -webkit-background-clip:text; background-clip:text; -webkit-text-fill-color:transparent; }
.plantilla-svg .efecto-trama::before { z-index:-1; color:var(--ef-sombra); -webkit-text-fill-color:var(--ef-sombra); transform:translate(.05em,.05em); }
.plantilla-svg .desde-abajo { align-content:end; }
`;

/** «y:276;alto:336» -> { y: 276, alto: 336 }. */
function leerCaja(texto: string | null): Record<string, number> {
  return Object.fromEntries(
    (texto ?? "").split(";").filter(Boolean).map((par) => {
      const [clave = "", valor = ""] = par.split(":");
      return [clave, Number(valor)];
    }),
  );
}

/** Cambia o agrega una propiedad en un atributo style (sirve igual para XHTML dentro del SVG y en las pruebas). */
function conPropiedad(style: string, propiedad: string, valor: string): string {
  const resto = style.split(";").filter((p) => p.trim() !== "" && p.split(":")[0]?.trim() !== propiedad);
  return `${[...resto, `${propiedad}:${valor}`].join(";")};`;
}

/**
 * Los títulos de los demás slides llevan el mismo efecto (pedido de Frank: todas las letras grandes con el estilo que
 * eligió). Un slide que ya tiene su letra grande con efecto (portada, cifra gigante) no suma otro: un foco por slide.
 * Los colores salen de la portada de la misma plantilla, así cada paleta los tiñe igual.
 */
function marcarTitulos(doc: Document): void {
  const colores = (doc.querySelector('[data-efecto-texto="portada"]')?.getAttribute("style") ?? "")
    .split(";").filter((p) => p.trim().startsWith("--ef-")).join(";");
  for (const grupo of Array.from(doc.querySelectorAll('[id^="slide-"], .molde'))) {
    if (grupo.querySelector("[data-efecto-texto]")) continue;
    for (const caja of Array.from(grupo.querySelectorAll('foreignObject[data-campo="{{titulo}}"]'))) {
      const div = caja.querySelector("div");
      if (!div) continue;
      caja.setAttribute("data-efecto-texto", "titulo");
      const propio = caja.getAttribute("style") ?? "";
      if (colores && !propio.includes("--ef-")) caja.setAttribute("style", propio ? `${propio};${colores}` : colores);
      // Bebas es angosta y baja: misma caja y misma interlínea, con la letra un 12 % más alta que la línea (como en
      // la portada: 124 sobre 112). Las mayúsculas no chocan y el efecto deja dibujar los acentos fuera de la caja.
      const linea = Number(/line-height:\s*([\d.]+)px/.exec(div.getAttribute("style") ?? "")?.[1]);
      if (linea) div.setAttribute("style", conPropiedad(div.getAttribute("style") ?? "", "font-size", `${Math.round(linea * 1.12)}px`));
    }
  }
}

/** Aplica el efecto del run a las cajas marcadas y a los títulos. Sin efecto, el SVG queda como la plantilla. */
export function aplicarEfecto(texto: string, efecto: EfectoTexto | undefined): string {
  if (!efecto || !texto.includes("data-efecto-texto=")) return texto;
  const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
  if (doc.querySelector("parsererror")) return texto;
  for (const caja of Array.from(doc.querySelectorAll("[data-efecto-caja]"))) {
    const c = leerCaja(caja.getAttribute("data-efecto-caja"));
    const div = caja.querySelector("div");
    if (!div) continue;
    let style = div.getAttribute("style") ?? "";
    if (c.y !== undefined) caja.setAttribute("y", String(c.y));
    if (c.alto !== undefined) {
      caja.setAttribute("height", String(c.alto));
      style = conPropiedad(style, "height", `${c.alto}px`);
    }
    if (c.fuente !== undefined) style = conPropiedad(style, "font-size", `${c.fuente}px`);
    if (c.linea !== undefined) style = conPropiedad(style, "line-height", `${c.linea}px`);
    if (c.min !== undefined) caja.setAttribute("data-fuente-min", String(c.min));
    if (c.abajo) div.setAttribute("class", `${div.getAttribute("class")} desde-abajo`);
    div.setAttribute("style", style);
  }
  marcarTitulos(doc);
  for (const caja of Array.from(doc.querySelectorAll("[data-efecto-texto]"))) {
    const div = caja.querySelector("div");
    if (!div) continue;
    caja.setAttribute("data-efecto-activo", efecto);
    const numero = caja.getAttribute("data-efecto-texto") === "numero";
    // El título de la portada deja su letra de siempre (y el remate de color de la Geométrica) por la de impacto.
    const clases = (div.getAttribute("class") ?? "").split(/\s+/).filter((k) => k !== "titulo");
    div.setAttribute("class", [...clases, "impacto", "efecto", `efecto-${efecto}`, ...(numero ? ["desde-abajo"] : [])].join(" "));
    if (!div.hasAttribute("data-texto")) div.setAttribute("data-texto", div.textContent ?? "");
  }
  for (const sobra of Array.from(doc.querySelectorAll("[data-sin-efecto]"))) sobra.remove();
  const estilo = doc.createElementNS("http://www.w3.org/2000/svg", "style");
  estilo.textContent = CSS_EFECTOS;
  doc.documentElement.append(estilo);
  return new XMLSerializer().serializeToString(doc);
}

const VACIAS = new Set(
  ("para como desde hasta sobre entre cada todo toda todos todas este esta estos estas pero donde cuando porque quien " +
    "sin con por que los las una uno unos unas del sus tus más mas muy qué cómo quem você seus suas seu sua pelo pela " +
    "uma não isso esse essa mais tudo onde quando porque").split(" "),
);

/** El trozo del título que lleva el marcador: una cifra con lo que cuenta, o la palabra con más peso. */
export function trozoClave(texto: string): string {
  const cifra = /\d[\d.,]*(?:\s?%)?(?:\s+\p{L}{3,})?/u.exec(texto);
  if (cifra) return cifra[0];
  const palabras = texto.match(/[\p{L}\p{N}-]+/gu) ?? [];
  const fuertes = palabras.filter((p) => !VACIAS.has(p.toLocaleLowerCase()));
  // A igual largo gana la última: el final de la frase es donde el ojo descansa.
  return (fuertes.length > 0 ? fuertes : palabras).reduce((mejor, p) => (p.length >= mejor.length ? p : mejor), "");
}

/** Escribe el texto en su div; con el marcador, envuelve el trozo clave. El texto que se lee es siempre el mismo. */
export function ponerTexto(div: HTMLElement, texto: string): void {
  div.textContent = texto;
  if (!div.classList.contains("efecto-marcador")) return;
  const clave = div.classList.contains("numero") ? texto : trozoClave(texto);
  const desde = clave ? texto.lastIndexOf(clave) : -1;
  if (desde < 0) return;
  // La marca no corta una palabra de su puntuación («MINUTOS:»): el «:» solo en la línea de abajo se ve roto.
  let hasta = desde + clave.length;
  while (hasta < texto.length && !/\s/.test(texto[hasta] ?? " ")) hasta += 1;
  const marca = document.createElementNS("http://www.w3.org/1999/xhtml", "span") as HTMLElement;
  marca.className = "marca-efecto";
  marca.textContent = texto.slice(desde, hasta);
  div.replaceChildren(texto.slice(0, desde), marca, texto.slice(hasta));
}
