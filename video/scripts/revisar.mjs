// Revisión de un guion antes de su MP4: dibuja la composición «QA» (cada escena justo antes de su corte) y devuelve lo
// que midió la sonda (src/qa/). La usan los dos renders del servidor y `npm run qa`.
import { renderStill, selectComposition } from "@remotion/renderer";

const MARCA_SONDA = "QA_ESTILOS "; // la misma de src/qa/Sonda.tsx

/** Los fallos del guion ([] = todo bien). Lanza si no se pudo medir: sin medida no se puede decir «está bien». */
export async function revisarGuion({ serveUrl, inputProps, chromiumOptions, puppeteerInstance, output = null, scale = 0.1 }) {
  let medido;
  const onBrowserLog = ({ text }) => { if (text.startsWith(MARCA_SONDA)) medido = JSON.parse(text.slice(MARCA_SONDA.length)); };
  const comun = { serveUrl, inputProps, chromiumOptions, puppeteerInstance };
  const composition = await selectComposition({ ...comun, id: "QA" });
  await renderStill({ ...comun, composition, output, imageFormat: "jpeg", scale, onBrowserLog });
  if (medido?.paneles !== inputProps.guion.escenas.length) throw new Error("la sonda no midió todas las escenas");
  return medido.fallos;
}

/** Para el render: nunca lo tumba. Devuelve el mensaje que lee el backend (app/video/render.py). */
export async function mensajeDeRevision(opciones) {
  const inicio = performance.now();
  try {
    const fallos = await revisarGuion(opciones);
    return { tipo: "revision", fallos, ms: Math.round(performance.now() - inicio) };
  } catch (error) {
    return { tipo: "revision", error: String(error?.message ?? error), ms: Math.round(performance.now() - inicio) };
  }
}
