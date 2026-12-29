/**
 * SD1e · «Mi cuenta»: hablar con /api/cuenta. Igual que sesion.ts, nada tira: `{ ok: false, error }` para mostrar.
 */
import type { Marca } from "./marcaPropia.ts";
import { json, pedir } from "./sesion";

export type Idioma = "es" | "pt-BR";

export interface Ficha {
  id: string;
  email: string;
  nombre: string;
  idioma: Idioma;
  pais: string; // ISO 3166-1 alfa-2, "" sin elegir
  verificado: boolean;
  tiene_clave: boolean;
  creado: number; // segundos desde 1970
  plan: string;
  marca: Marca | Record<string, never>; // E4: {} mientras no la guarde
}

/** SD3b · Carruseles usados en las últimas 24 h. `cupo` 0 = sin límite; `libera`: cuándo vuelve uno (s). */
export interface Uso {
  usados: number;
  cupo: number;
  libera: number | null;
}

/** «3 de 5 carruseles en las últimas 24 h» y cuándo se libera el próximo (null si no hace falta decirlo). */
export function textoUso(uso: Uso): { titulo: string; detalle: string | null } {
  if (uso.cupo === 0) return { titulo: `${uso.usados} carruseles en las últimas 24 h · sin límite`, detalle: null };
  const titulo = `${uso.usados} de ${uso.cupo} carruseles en las últimas 24 h`;
  if (uso.usados < uso.cupo || uso.libera === null) return { titulo, detalle: null };
  const hora = new Date(uso.libera * 1000).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });
  return { titulo, detalle: `Llegaste al límite de la beta. El próximo se libera a las ${hora}.` };
}

/** Nota corta junto a ▶ Generar: «Te quedan 4 de 5 (24 h)». null sin límite (no hace falta decirlo). */
export function notaCupo(uso: Uso): string | null {
  if (uso.cupo === 0) return null;
  const quedan = Math.max(0, uso.cupo - uso.usados);
  return quedan === 0 ? textoUso(uso).detalle ?? "Llegaste al límite de 24 h" : `Te quedan ${quedan} de ${uso.cupo} (24 h)`;
}

export interface Cuenta {
  usuario: Ficha;
  editable: boolean;
  cobro: { disponible: boolean; plan: string; uso: Uso | null };
}

export const verCuenta = () => pedir<Cuenta>("/api/cuenta");

export const editarPerfil = (cambios: Partial<Pick<Ficha, "nombre" | "idioma" | "pais">>) =>
  pedir<{ usuario: Ficha }>("/api/cuenta", json(cambios, "PATCH"));

export const guardarMarca = (marca: Marca) => pedir<{ usuario: Ficha }>("/api/cuenta/marca", json(marca, "PUT"));

/** El servidor lo deja en un círculo con el fondo que lo destaca. Hace falta tener la marca guardada. */
export const subirLogo = (archivo: File) =>
  pedir<{ usuario: Ficha }>("/api/cuenta/logo", { method: "PUT", body: archivo, headers: { "Content-Type": "application/octet-stream" } });

export const quitarLogo = () => pedir<{ usuario: Ficha }>("/api/cuenta/logo", { method: "DELETE" });

export const cambiarClave = (actual: string, nueva: string) =>
  pedir<{ usuario: Ficha }>("/api/cuenta/clave", json({ actual, nueva }));

export const cerrarOtrasSesiones = () => pedir<{ cerradas: number }>("/api/cuenta/cerrar-otras", { method: "POST" });

export const eliminarCuenta = (confirmar: string) =>
  pedir<{ eliminada: boolean }>("/api/cuenta", json({ confirmar }, "DELETE"));

/** La descarga de los datos es un enlace directo (el servidor manda el archivo con su nombre). */
export const URL_EXPORTAR = "/api/cuenta/exportar";

/** Países ofrecidos primero (la región del producto); el resto se escribe con su código. */
export const PAISES = ["AR", "BR", "UY", "CL", "PY", "BO", "PE", "CO", "EC", "VE", "MX", "CR", "PA", "DO", "ES", "PT", "US"];

/** Nombre del país en el idioma de la interfaz (Intl), o el código si el navegador no lo sabe. */
export function nombrePais(codigo: string, idioma: Idioma = "es"): string {
  try {
    return new Intl.DisplayNames([idioma], { type: "region" }).of(codigo) ?? codigo;
  } catch {
    return codigo;
  }
}

/** «Miembro desde diciembre de 2026». */
export function miembroDesde(creado: number, idioma: Idioma = "es"): string {
  const fecha = new Date(creado * 1000).toLocaleDateString(idioma, { month: "long", year: "numeric" });
  return `Miembro desde ${fecha}`;
}
