// R3 · Render residente: un Node que queda abierto con Chrome y el bundle listos, para no pagar el arranque
// (~1,5 s: módulos, bundle, abrir Chrome dos veces) en cada Reel. Lo lanza y lo usa el backend (app/video/render.py).
// Protocolo, una línea JSON por mensaje:
//   entrada  {"tipo":"render","id":"…","props":"<props.json>","salida":"<salida.mp4>"}  |  {"tipo":"cancelar","id":"…"}
//   salida   {"id":"…","tipo":"revision","fallos":[…]} {"id":"…","tipo":"progreso","pct":42} … {"id":"…","tipo":"medida",…} {"id":"…","tipo":"listo"}
//            o {"id":"…","tipo":"error","mensaje":"…"}  o {"id":"…","tipo":"bloqueado","fallos":[…]} (dato falso: no hay MP4)
// Los trabajos van de a uno (en orden). Si stdin se cierra (el servidor terminó) o pasa RENDER_OCIOSO_MS sin
// trabajo (10 min), cierra Chrome y sale: no queda memoria tomada. Si Chrome falla, se vuelve a abrir en el próximo.
import { makeCancelSignal, openBrowser, renderMedia, selectComposition } from "@remotion/renderer";
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { empaquetado, opcionesChrome, opcionesCodificado } from "./opciones-render.mjs";
import { revisarYCorregir } from "./revisar.mjs";

const OCIOSO_MS = Number(process.env.RENDER_OCIOSO_MS ?? 600000);
const decir = (dato) => process.stdout.write(JSON.stringify(dato) + "\n");

let navegador = null;
let cola = Promise.resolve();
let actual = null; // { id, cancelar }
let reloj = null;

async function chrome() {
  if (!navegador) navegador = await openBrowser("chrome", { chromiumOptions: opcionesChrome() });
  return navegador;
}

async function cerrar(codigo = 0) {
  try {
    await navegador?.close({ silent: true });
  } catch {
    // ya estaba cerrado
  }
  process.exit(codigo);
}

function esperarOcioso() {
  clearTimeout(reloj);
  reloj = setTimeout(() => cerrar(0), OCIOSO_MS);
}

async function renderizar({ id, props, salida }) {
  const inicio = performance.now();
  const marcas = {};
  const marcar = (nombre) => { if (!(nombre in marcas)) marcas[nombre] = Math.round(performance.now() - inicio); };
  const { cancelSignal, cancel } = makeCancelSignal();
  actual = { id, cancelar: cancel };
  try {
    const pedido = JSON.parse(readFileSync(props, "utf8"));
    const serveUrl = await empaquetado();
    marcar("bundle");
    const puppeteerInstance = await chrome();
    marcar("chrome_listo");
    const { inputProps, mensaje, bloqueado } = await revisarYCorregir({ serveUrl, inputProps: pedido, puppeteerInstance });
    decir({ id, ...mensaje });
    if (bloqueado) return;
    marcar("revision");
    const composition = await selectComposition({ serveUrl, id: "Guion", inputProps, puppeteerInstance });
    marcar("composicion");
    let ultimo = -1;
    await renderMedia({
      ...opcionesCodificado(),
      composition,
      serveUrl,
      inputProps,
      outputLocation: salida,
      puppeteerInstance,
      cancelSignal,
      onStart: ({ resolvedConcurrency }) => { marcas.concurrencia = resolvedConcurrency; },
      onProgress: ({ progress, renderedFrames, encodedFrames, stitchStage }) => {
        if (renderedFrames > 0) marcar("primer_cuadro");
        if (renderedFrames >= composition.durationInFrames) marcar("cuadros");
        if (encodedFrames >= composition.durationInFrames) marcar("codificado");
        if (stitchStage === "muxing") marcar("mezcla");
        const pct = Math.floor(progress * 100);
        if (pct !== ultimo) {
          ultimo = pct;
          decir({ id, tipo: "progreso", pct });
        }
      },
    });
    marcar("fin");
    decir({ id, tipo: "medida", residente: true, cuadros: composition.durationInFrames, fps: composition.fps, marcas });
    decir({ id, tipo: "listo" });
  } catch (error) {
    decir({ id, tipo: "error", mensaje: String(error?.stack ?? error) });
    // Chrome pudo quedar en mal estado: el próximo trabajo abre uno nuevo.
    const viejo = navegador;
    navegador = null;
    viejo?.close({ silent: true }).catch(() => {});
  } finally {
    actual = null;
    esperarOcioso();
  }
}

const lector = createInterface({ input: process.stdin });
lector.on("line", (linea) => {
  let pedido;
  try {
    pedido = JSON.parse(linea);
  } catch {
    return;
  }
  if (pedido.tipo === "render") {
    clearTimeout(reloj);
    cola = cola.then(() => renderizar(pedido));
  } else if (pedido.tipo === "cancelar" && actual?.id === pedido.id) {
    actual.cancelar();
  }
});
lector.on("close", () => {
  actual?.cancelar(); // el servidor terminó: no se sigue gastando CPU
  cola.then(() => cerrar(0));
});
esperarOcioso();
decir({ tipo: "preparado" });
