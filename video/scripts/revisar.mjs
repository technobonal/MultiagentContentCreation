// Revisión de un guion antes de su MP4: dibuja la composición «QA» (cada escena justo antes de su corte) y lee lo que
// midió la sonda (src/qa/). La usan los dos renders del servidor y `npm run qa`.
// Si algo no quedó bien, el render lo corrige solo (`revisarYCorregir`): primero más tiempo, después letra más chica.
import { renderStill, selectComposition } from "@remotion/renderer";
import { corregir, esDatoFalso, estiloSugerido } from "./corregir.mjs";

const MARCA_SONDA = "QA_ESTILOS "; // la misma de src/qa/Sonda.tsx

/** Lo que midió la sonda: { fallos, cuadros, total }. Lanza si no se pudo medir: sin medida no se puede decir «está bien». */
async function medir({ serveUrl, inputProps, chromiumOptions, puppeteerInstance, output = null, scale = 0.1 }) {
  let medido;
  const onBrowserLog = ({ text }) => { if (text.startsWith(MARCA_SONDA)) medido = JSON.parse(text.slice(MARCA_SONDA.length)); };
  const comun = { serveUrl, inputProps, chromiumOptions, puppeteerInstance };
  const composition = await selectComposition({ ...comun, id: "QA" });
  await renderStill({ ...comun, composition, output, imageFormat: "jpeg", scale, onBrowserLog });
  if (medido?.paneles !== inputProps.guion.escenas.length) throw new Error("la sonda no midió todas las escenas");
  return medido;
}

/** Los fallos del guion tal como está ([] = todo bien). */
export const revisarGuion = async (opciones) => (await medir(opciones)).fallos;

/**
 * Para el render: devuelve { inputProps, mensaje, bloqueado }. `inputProps` es el guion a renderizar (corregido si
 * hizo falta) y `mensaje` lo que lee el backend (app/video/render.py). Si la revisión no pudo correr, no lo tumba:
 * avisa y se renderiza el original. Si un número no coincide con su texto, `bloqueado`: ese video no se hace.
 */
export async function revisarYCorregir(opciones) {
  const inicio = performance.now();
  const ms = () => Math.round(performance.now() - inicio);
  const { inputProps } = opciones;
  const medirGuion = (guion) => medir({ ...opciones, inputProps: { ...inputProps, guion } });
  try {
    const { guion, fallos, intentos } = await corregir(inputProps.guion, medirGuion);
    const falsos = fallos.filter(esDatoFalso);
    if (falsos.length > 0) return { inputProps, bloqueado: true, mensaje: { tipo: "bloqueado", fallos: falsos, ms: ms() } };
    const sugerido = fallos.length > 0 ? await estiloSugerido(inputProps.guion, medirGuion) : undefined;
    return { inputProps: { ...inputProps, guion }, bloqueado: false, mensaje: { tipo: "revision", fallos, intentos, sugerido, ms: ms() } };
  } catch (error) {
    return { inputProps, bloqueado: false, mensaje: { tipo: "revision", error: String(error?.message ?? error), ms: ms() } };
  }
}
