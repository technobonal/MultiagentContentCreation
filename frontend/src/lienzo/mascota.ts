/**
 * mascota.ts — Kira, la mascota de Fidalia, acompaña cada slide. Función pura, sin red.
 *
 * Kira camina bajo la barra de progreso, en el margen de abajo (que ningún diseño usa para contenido): queda debajo
 * del tramo del slide que se ve, así avanza con el carrusel y nunca tapa un texto, una foto ni un sello.
 * La pose sale de lo que dice el slide (su molde o su rol), nunca del LLM, y no lleva texto (sirve en cualquier idioma).
 * Un slide sin barra de progreso o con la carta coleccionable (que ya muestra a Kira) queda sin mascota.
 */
import type { Molde } from "../timeline/types.ts";

export type Pose = "lupa" | "piensa" | "sorpresa" | "duda" | "lista" | "senala" | "sello";

/** Alto de Kira en el slide (px del SVG de 1080 de ancho) y su distancia a la barra. */
export const ALTO_MASCOTA = 118;
const SEPARACION = 10;

const POSE_POR_MOLDE: Readonly<Record<Molde, Pose | null>> = {
  dato: "sorpresa",
  comparacion: "duda",
  lista: "lista",
  carta: null,
};

const POSE_POR_ROL: Readonly<Record<string, Pose>> = {
  gancho: "lupa",
  segundo_gancho: "sorpresa",
  desarrollo: "piensa",
  cierre: "senala",
  fuentes: "sello",
};

/** La pose de un slide: primero su molde (si tiene uno), después su rol; null = sin mascota. */
export function poseDelSlide(rol: string | null, molde: string | null): Pose | null {
  if (molde && molde in POSE_POR_MOLDE) return POSE_POR_MOLDE[molde as Molde];
  return POSE_POR_ROL[rol ?? ""] ?? "piensa";
}

/**
 * Pone a Kira en cada slide, sobre el tramo de su barra de progreso. `imagenes` da la imagen (data URI) de cada pose;
 * las proporciones de cada pose (ancho / alto) evitan deformarla. Sin barra o sin pose, el slide queda igual.
 */
export function ponerMascota(
  texto: string,
  imagenes: Readonly<Record<Pose, { href: string; proporcion: number }>>,
): string {
  if (!texto.includes('id="progreso-')) return texto;
  const doc = new DOMParser().parseFromString(texto, "image/svg+xml");
  if (doc.querySelector("parsererror")) return texto;
  const SVG = "http://www.w3.org/2000/svg";
  for (const slide of Array.from(doc.querySelectorAll('[id^="slide-"]'))) {
    const n = Number(/^slide-(\d+)$/.exec(slide.id)?.[1]);
    const tramos = Array.from(slide.querySelectorAll(`[id="progreso-${n}"] rect`));
    const tramo = tramos[n - 1];
    const pose = poseDelSlide(slide.getAttribute("data-rol"), slide.getAttribute("data-molde-activo"));
    if (!n || !tramo || !pose) continue;
    const x = Number(tramo.getAttribute("x")), y = Number(tramo.getAttribute("y")), ancho = Number(tramo.getAttribute("width"));
    const { href, proporcion } = imagenes[pose];
    const w = Math.round(ALTO_MASCOTA * proporcion);
    const img = doc.createElementNS(SVG, "image");
    img.setAttribute("class", "mascota");
    img.setAttribute("data-pose", pose);
    img.setAttribute("x", String(Math.round(x + ancho / 2 - w / 2)));
    img.setAttribute("y", String(Math.round(y + Number(tramo.getAttribute("height") ?? 0) + SEPARACION)));
    img.setAttribute("width", String(w));
    img.setAttribute("height", String(ALTO_MASCOTA));
    img.setAttribute("href", href);
    img.setAttribute("pointer-events", "none");
    slide.appendChild(img);
  }
  return new XMLSerializer().serializeToString(doc);
}
