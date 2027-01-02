/**
 * E4 · «Tu marca»: cómo firma la persona y el estilo con el que arranca cada pieza nueva. Se guarda una vez en su
 * cuenta y es solo un punto de partida: en cada pieza se puede cambiar todo.
 *
 * La marca leída vive aquí (un almacén mínimo) porque la usan tres pantallas que no están juntas: «Mi cuenta», el
 * formulario y el texto para publicar.
 */
import { useSyncExternalStore } from "react";
import { disenoDeCarrusel, type Pedido, type Plantilla } from "../generar/api.ts";
import { efectosDe } from "../generar/SlidesEspeciales.tsx";
import type { Idioma, TamanoLetra } from "../timeline/types.ts";
import type { Red } from "../lienzo/textoPublicar.ts";

export interface Marca {
  nombre: string;
  usuario: string; // Instagram, sin arroba
  plantilla: string; // "auto" o el id de un diseño de carrusel
  variante: string;
  tamano_letra: TamanoLetra;
  efecto: NonNullable<Pedido["efecto"]>;
  idioma: Idioma;
  en_imagen?: "si" | "no"; // firma también dentro de la imagen; sin valor, sí
  logo?: string; // huella del logo guardado (la pone el servidor); sin valor, no hay
}

/** La dirección cambia con la huella: un logo nuevo no se confunde con el que guardó el navegador. */
export const urlLogo = (huella: string) => `/api/cuenta/logo?v=${huella}`;

/** `undefined`: todavía no se leyó. `null`: no hay cuentas. `{}`: tiene cuenta y no la guardó. */
export type MarcaLeida = Marca | Record<string, never> | null | undefined;

let actual: MarcaLeida;
const oyentes = new Set<() => void>();

export function fijarMarca(marca: MarcaLeida): void {
  if (JSON.stringify(marca) === JSON.stringify(actual)) return; // la misma: no vuelve a aplicarse en el formulario
  actual = marca;
  oyentes.forEach((avisar) => avisar());
}

export const marcaActual = (): MarcaLeida => actual;

export const useMarca = (): MarcaLeida =>
  useSyncExternalStore((avisar) => (oyentes.add(avisar), () => void oyentes.delete(avisar)), marcaActual);

export const tieneMarca = (m: MarcaLeida): m is Marca => !!m && "plantilla" in m;

const disenoDe = (plantilla: string) => /_pasos_([a-z0-9]+)_/.exec(plantilla)?.[1] ?? null;

/** El póster del diseño de la marca, para el mismo objetivo; sin diseño fijo o sin ese par, el que ya estaba. Sin tipo
 * elegido, ninguno: el tipo depende del documento y lo elige la persona. */
function posterDeMarca(p: Pedido, m: Marca, posters: readonly Plantilla[]): Plantilla | undefined {
  if (!p.poster) return undefined;
  const objetivo = p.poster.objetivo;
  const elegido = posters.find((x) => x.id === p.poster!.plantilla);
  const diseno = disenoDe(m.plantilla);
  return posters.find((x) => diseno && x.tipo_mensaje === objetivo && disenoDeCarrusel(x) === diseno) ?? elegido;
}

/** Lo que cambia en el pedido para que salga con la marca. El efecto que el diseño no tiene pasa a «Automático». */
export function estiloDeMarca(p: Pedido, m: Marca, posters: readonly Plantilla[]): Partial<Pedido> {
  const comun = { idioma: m.idioma, plantilla: m.plantilla, variante: m.variante, tamanoLetra: m.tamano_letra };
  // La forma no es parte de la marca: si el diseño no cambia, queda la elegida.
  const composicion = p.plantilla === m.plantilla ? p.composicion : "auto";
  if (p.pieza !== "poster") return { ...comun, composicion, efecto: m.efecto };
  const poster = posterDeMarca(p, m, posters);
  if (!poster) return { ...comun, composicion };
  return {
    ...comun,
    composicion,
    efecto: efectosDe(poster).some((e) => e.id === m.efecto) ? m.efecto : "auto",
    poster: { plantilla: poster.id, formato: poster.formato ?? "poster_4x5", objetivo: poster.tipo_mensaje ?? "" },
  };
}

const VACIOS: Partial<Pedido> = { tamanoLetra: "mediana", efecto: "auto" }; // «sin valor» significa esto

/** ¿El pedido ya sale con la marca? Solo mira lo que se ve en esa pieza. */
export function esMiMarca(p: Pedido, m: Marca, posters: readonly Plantilla[]): boolean {
  const claves: (keyof Pedido)[] =
    p.pieza === "poster" ? ["idioma", "efecto", "poster"] : ["idioma", "plantilla", "variante", "tamanoLetra", "efecto"];
  const quiere = estiloDeMarca(p, m, posters);
  return claves.every((c) => {
    if (c === "poster") return (quiere.poster?.plantilla ?? p.poster?.plantilla) === p.poster?.plantilla;
    return !(c in quiere) || (p[c] ?? VACIOS[c]) === quiere[c];
  });
}

/** La firma del texto para publicar. En LinkedIn el usuario de Instagram no enlaza a nadie: va el nombre. */
export function firmaDe(m: MarcaLeida, red: Red, idioma: Idioma): string {
  if (!tieneMarca(m)) return "";
  const quien = red === "instagram" && m.usuario ? `@${m.usuario}` : m.nombre;
  if (!quien) return "";
  return idioma === "pt-BR" ? `✨ Siga ${quien} para ver mais.` : `✨ Sigue a ${quien} para ver más.`;
}

/** El formulario y «Mi cuenta» viven en pestañas distintas: la app escucha este aviso y abre «Tu marca». */
export const ABRIR_MARCA = "fidalia:abrir-marca";
export const abrirMarca = () => window.dispatchEvent(new Event(ABRIR_MARCA));
