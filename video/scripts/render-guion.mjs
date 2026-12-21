// RM1-e · Renderiza un guion a MP4 en un proceso de un solo uso (node scripts/render-guion.mjs <props.json> <salida.mp4>).
// El backend usa primero el render residente (render-residente.mjs, R3) y vuelve a este si aquel falla.
// Escribe una línea JSON por avance en stdout: {"tipo":"revision","fallos":[]}, {"tipo":"progreso","pct":42} y al final {"tipo":"listo"}.
// Opciones de codificación, de Chrome y el bundle reusado: opciones-render.mjs (compartidas con el residente).
import { renderMedia, selectComposition } from "@remotion/renderer";
import { readFileSync } from "node:fs";
import { empaquetado, opcionesChrome, opcionesCodificado } from "./opciones-render.mjs";
import { revisarYCorregir } from "./revisar.mjs";

const [propsRuta, salida] = process.argv.slice(2);
if (!propsRuta || !salida) {
  console.error("uso: node scripts/render-guion.mjs <props.json> <salida.mp4>");
  process.exit(2);
}
const decir = (dato) => process.stdout.write(JSON.stringify(dato) + "\n");
// R1 · Medida por fase (ms desde que arrancó Node): sale al final como {"tipo":"medida",...}; el backend la anota en el log.
const marcas = {};
const marcar = (nombre) => { if (!(nombre in marcas)) marcas[nombre] = Math.round(performance.now()); };
marcar("modulos");

const pedido = JSON.parse(readFileSync(propsRuta, "utf8"));
const serveUrl = await empaquetado();
marcar("bundle");
const { inputProps, mensaje, bloqueado } = await revisarYCorregir({ serveUrl, inputProps: pedido, chromiumOptions: opcionesChrome() });
decir(mensaje);
if (bloqueado) process.exit(0); // un dato falso no se publica: no hay MP4
marcar("revision");
const composition = await selectComposition({ serveUrl, id: "Guion", inputProps, chromiumOptions: opcionesChrome() });
marcar("composicion");
let ultimo = -1;
await renderMedia({
  ...opcionesCodificado(),
  composition,
  serveUrl,
  outputLocation: salida,
  inputProps,
  onStart: ({ resolvedConcurrency }) => { marcar("chrome_listo"); marcas.concurrencia = resolvedConcurrency; },
  onProgress: ({ progress, renderedFrames, encodedFrames, stitchStage }) => {
    if (renderedFrames > 0) marcar("primer_cuadro");
    if (renderedFrames >= composition.durationInFrames) marcar("cuadros");
    if (encodedFrames >= composition.durationInFrames) marcar("codificado");
    if (stitchStage === "muxing") marcar("mezcla");
    const pct = Math.floor(progress * 100);
    if (pct !== ultimo) {
      ultimo = pct;
      decir({ tipo: "progreso", pct });
    }
  },
});
marcar("fin");
decir({ tipo: "medida", cuadros: composition.durationInFrames, fps: composition.fps, marcas });
decir({ tipo: "listo" });
