/**
 * SD1d · Sesión: quién entró y qué ofrece la pantalla de ingreso (GET /api/sesion), entrar con contraseña, crear la
 * cuenta y salir. Ninguna función tira: devuelven `{ ok: false, error }` con el motivo del servidor para mostrarlo.
 * La cookie de sesión es HttpOnly: el frontend nunca la ve, solo pregunta al servidor.
 */

export interface UsuarioPublico {
  id: string;
  email: string;
  nombre: string;
  sin_confirmar?: boolean; // tiene que escribir el código del email antes de usar la app
  admin?: boolean; // administra la plataforma (el servidor lo vuelve a comprobar en cada pedido)
}

export interface EstadoSesion {
  usuario: UsuarioPublico | null;
  cuentas: boolean; // false: un solo usuario local, sin pantalla de ingreso
  google: boolean; // ¿mostrar «Entrar con Google»?
  registro: boolean; // ¿mostrar «Crear cuenta»?
  recuperar?: boolean; // ¿el servidor puede mandar el email para una contraseña nueva?
}

export type Resultado<T> = { ok: true; valor: T } | { ok: false; error: string };

/** Mínimo de la contraseña (igual que `CLAVE_MIN` en backend/app/cuentas/claves.py). */
export const CLAVE_MIN = 10;

async function motivo(r: Response): Promise<string> {
  try {
    const cuerpo = await r.json();
    if (typeof cuerpo?.detail === "string") return cuerpo.detail;
  } catch {
    /* sin cuerpo JSON: el mensaje genérico de abajo */
  }
  return `El servidor respondió ${r.status}.`;
}

export async function pedir<T>(url: string, init?: RequestInit): Promise<Resultado<T>> {
  try {
    const r = await fetch(url, { credentials: "same-origin", ...init });
    if (!r.ok) return { ok: false, error: await motivo(r) };
    return { ok: true, valor: (await r.json()) as T };
  } catch {
    return { ok: false, error: "No hay conexión con el servidor." };
  }
}

export const json = (cuerpo: unknown, method = "POST"): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(cuerpo),
});

export const leerSesion = () => pedir<EstadoSesion>("/api/sesion");

export const entrar = (email: string, clave: string) =>
  pedir<{ usuario: UsuarioPublico }>("/api/sesion", json({ email, clave }));

export const crearCuenta = (email: string, nombre: string, clave: string) =>
  pedir<{ usuario: UsuarioPublico }>("/api/sesion/registro", json({ email, nombre, clave, idioma: idiomaDelNavegador() }));

/** El idioma de los emails de una cuenta nueva (después se cambia en «Mi cuenta»). */
export const idiomaDelNavegador = (idioma = globalThis.navigator?.language ?? ""): "es" | "pt-BR" =>
  /^pt\b/i.test(idioma) ? "pt-BR" : "es";

export const confirmarEmail = (codigo: string) =>
  pedir<{ usuario: UsuarioPublico }>("/api/sesion/confirmar", json({ codigo }));

export const reenviarCodigo = () => pedir<unknown>("/api/sesion/confirmar/reenviar", { method: "POST" });

/** Solo los números de lo escrito o pegado, hasta seis. */
export const limpiarCodigo = (texto: string): string => texto.replace(/\D/g, "").slice(0, 6);

/** Pide el email con el enlace. El servidor responde igual exista o no la cuenta. */
export const pedirRecuperacion = (email: string) => pedir<unknown>("/api/sesion/recuperar", json({ email }));

export const ponerClaveNueva = (codigo: string, clave: string) =>
  pedir<{ usuario: UsuarioPublico }>("/api/sesion/clave-nueva", json({ codigo, clave }));

/** El código del enlace del email (`#/clave/<código>`; va en el hash para que no quede en ningún registro del servidor). */
export function codigoDeClave(hash: string): string | null {
  return /^#\/clave\/([\w.-]+)$/.exec(hash)?.[1] ?? null;
}

export const salir = () => pedir<unknown>("/api/sesion", { method: "DELETE" });

/** «Entrar con Google» es una navegación completa (Google vuelve a /api/sesion/google/callback y de ahí a «/»). */
export const URL_GOOGLE = "/api/sesion/google";

/** Iniciales para el avatar: dos palabras → sus iniciales; una → sus dos primeras letras. */
export function iniciales(nombre: string, email = ""): string {
  const palabras = (nombre.trim() || email.split("@")[0] || "?").split(/[\s._-]+/).filter(Boolean);
  const [a = "?", b] = palabras;
  const texto = b ? a.charAt(0) + b.charAt(0) : a.slice(0, 2);
  return texto.toUpperCase();
}

/** El aviso que deja el regreso de Google en `?ingreso=` (null si no hay o no se conoce). */
export function mensajeIngreso(busqueda: string): string | null {
  const motivo = new URLSearchParams(busqueda).get("ingreso");
  const mensajes: Record<string, string> = {
    cancelado: "Cancelaste el ingreso con Google.",
    fallo: "Google no pudo confirmar tu cuenta. Prueba de nuevo.",
    no_habilitado: "Ese email no tiene acceso todavía. Pide una invitación.",
  };
  return motivo ? (mensajes[motivo] ?? null) : null;
}

export const problemaEmail = (email: string): string | null =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? null : "Escribe un email válido.";

export const problemaClaveNueva = (clave: string): string | null =>
  clave.length < CLAVE_MIN ? `La contraseña necesita al menos ${CLAVE_MIN} caracteres.` : null;

/** Validación previa del formulario (el servidor vuelve a validar). Devuelve el problema o null. */
export function problemaFormulario(modo: "entrar" | "crear", email: string, clave: string): string | null {
  const delEmail = problemaEmail(email);
  if (delEmail) return delEmail;
  if (!clave) return "Escribe tu contraseña.";
  return modo === "crear" ? problemaClaveNueva(clave) : null;
}

/** Avisa a la app cuando una llamada a /api responde 401 (la sesión venció): vuelve la pantalla de ingreso. */
export function vigilarSesion(alVencer: () => void): () => void {
  const original = globalThis.fetch;
  globalThis.fetch = async (...args) => {
    const r = await original(...args);
    const url = typeof args[0] === "string" ? args[0] : args[0] instanceof URL ? args[0].href : args[0].url;
    if (r.status === 401 && url.includes("/api/") && !url.includes("/api/sesion")) alVencer();
    return r;
  };
  return () => {
    globalThis.fetch = original;
  };
}
