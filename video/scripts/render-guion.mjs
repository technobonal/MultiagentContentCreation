// RM1-e · Renderiza un guion a MP4 (lo llama el backend: node scripts/render-guion.mjs <props.json> <salida.mp4>).
// Escribe una línea JSON por avance en stdout: {"tipo":"progreso","pct":42} y al final {"tipo":"listo"}.
// El bundle (webpack) se arma una vez y se reusa mientras no cambie el código de video/src: así un render
// tarda lo que tarda el video, no el empaquetado.
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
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

// Huella del código: la fecha más nueva de src/ y de public/ (tipografías, sonido). Si cambia, se vuelve a empaquetar.
function huella(carpeta) {
  let mayor = 0;
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre);
    const info = statSync(ruta);
    mayor = Math.max(mayor, info.isDirectory() ? huella(ruta) : info.mtimeMs);
  }
  return mayor;
}

async function empaquetado() {
  await import("./copiar-fuentes.mjs");
  const carpeta = join(raiz, "out", "bundle");
  const marca = join(raiz, "out", "bundle.huella");
  const actual = `${huella(join(raiz, "src"))}-${huella(join(raiz, "public"))}`; // S3: la biblioteca de sonido también
  if (existsSync(join(carpeta, "index.html")) && existsSync(marca) && readFileSync(marca, "utf8") === actual) {
    return carpeta;
  }
  const url = await bundle({ entryPoint: join(raiz, "src", "index.ts"), outDir: carpeta, publicDir: join(raiz, "public") });
  writeFileSync(marca, actual);
  return url;
}

const inputProps = JSON.parse(readFileSync(propsRuta, "utf8"));
const serveUrl = await empaquetado();
marcar("bundle");
const composition = await selectComposition({ serveUrl, id: "Guion", inputProps });
marcar("composicion");
let ultimo = -1;
await renderMedia({
  composition,
  serveUrl,
  codec: "h264",
  outputLocation: salida,
  inputProps,
  // Reels: H.264 + yuv420p es lo que Instagram acepta sin volver a comprimir mal.
  pixelFormat: "yuv420p",
  // Peso (pedido de Frank, 2026-12-14: ~10 MB sin perder calidad). Medido con el folleto (19 s, fotos con zoom):
  // CRF 18/medium/JPEG 80 = 11,6 MB; CRF 20/slow/JPEG 90 = 7,2 MB con 45,7 dB de PSNR contra el anterior
  // (imperceptible) y el mismo tiempo de render. Los frames en JPEG 90 evitan comprimir dos veces los bordes del texto.
  // R2 (2026-12-15): preset slow → veryfast. Codificar compite por la CPU con el dibujo de los cuadros: con Cristal
  // líquido el total baja de 20,3 a 17,3 s; el peso no sube (5,3 → 5,2 MB; con fotos 1,6 → 1,3 MB) y la calidad no
  // cambia a la vista (PSNR 43,6 dB; con fotos 47 dB contra slow).
  // Las variables de entorno quedan para volver a medir sin tocar el código.
  crf: Number(process.env.VIDEO_CRF ?? 20),
  x264Preset: process.env.VIDEO_PRESET ?? "veryfast",
  jpegQuality: Number(process.env.VIDEO_JPEG ?? 90),
  // S3: con música, AAC 128 kbps (lo que pide Instagram; ~0,3 MB por cada 20 s).
  audioCodec: "aac",
  audioBitrate: "128k",
  // R2 · Palancas del dibujo de los cuadros (lo que más tarda). Medido en la PC de desarrollo (6 núcleos):
  //   · concurrencia: la de Remotion (6) ya satura la CPU; 4, 8 o 10 no mejoran. Queda la de Remotion.
  //   · gl "angle" (Chrome dibuja con la GPU vía Direct3D): Póster plano 13,6 → 12,3 s, Cristal líquido 19,0 → 16,5 s,
  //     PSNR 43,7 dB contra el de siempre (igual a la vista). "swangle" es 3 veces más lento. Solo en Windows: en un
  //     Linux sin GPU queda el motor por defecto de Chrome.
  ...(process.env.VIDEO_CONCURRENCIA ? { concurrency: Number(process.env.VIDEO_CONCURRENCIA) } : {}),
  chromiumOptions: { gl: process.env.VIDEO_GL || (process.platform === "win32" ? "angle" : null) },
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
