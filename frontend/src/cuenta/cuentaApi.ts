/**
 * SD1e · «Mi cuenta»: hablar con /api/cuenta. Igual que sesion.ts, nada tira: `{ ok: false, error }` para mostrar.
 */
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
}

export interface Cuenta {
  usuario: Ficha;
  editable: boolean;
  cobro: { disponible: boolean; plan: string };
}

export const verCuenta = () => pedir<Cuenta>("/api/cuenta");

export const editarPerfil = (cambios: Partial<Pick<Ficha, "nombre" | "idioma" | "pais">>) =>
  pedir<{ usuario: Ficha }>("/api/cuenta", json(cambios, "PATCH"));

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
