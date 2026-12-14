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
const composition = await selectComposition({ serveUrl, id: "Guion", inputProps });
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
  // Las variables de entorno quedan para volver a medir sin tocar el código.
  crf: Number(process.env.VIDEO_CRF ?? 20),
  x264Preset: process.env.VIDEO_PRESET ?? "slow",
  jpegQuality: Number(process.env.VIDEO_JPEG ?? 90),
  // S3: con música, AAC 128 kbps (lo que pide Instagram; ~0,3 MB por cada 20 s).
  audioCodec: "aac",
  audioBitrate: "128k",
  onProgress: ({ progress }) => {
    const pct = Math.floor(progress * 100);
    if (pct !== ultimo) {
      ultimo = pct;
      decir({ tipo: "progreso", pct });
    }
  },
});
decir({ tipo: "listo" });
