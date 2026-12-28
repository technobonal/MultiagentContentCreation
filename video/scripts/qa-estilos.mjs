// QA automático de estilos: revisa que en cada estilo el texto entre en el cuadro, termine de escribirse medio segundo
// antes del corte, no se encime y que el número final sea el de la fuente. No genera MP4: una imagen por guion.
//   npm run qa                         todos los estilos
//   npm run qa -- garabato cromo       solo esos
//   npm run qa -- --caso=limite        un solo guion de prueba (src/qa/casos.json)
//   npm run qa -- --efecto=peluche     con esa letra con efecto (R2) en todos los lugares
//   npm run qa -- --tamano=grande       con la letra pequena o grande (TL3)
//   npm run qa -- --guiones=ruta.json  otros guiones: [{ "nombre": "…", "guion": { … } }] (para medir falsas alarmas)
// Deja una hoja de contacto por prueba en out/qa/ y termina con código 1 si hay fallos.
import { openBrowser } from "@remotion/renderer";
import { createReadStream, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";
import { empaquetado, opcionesChrome } from "./opciones-render.mjs";
import { revisarGuion } from "./revisar.mjs";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..");
const salida = join(raiz, "out", "qa");
const A_LA_VEZ = Number(process.env.QA_A_LA_VEZ ?? 2); // de a dos: más rápido sin saturar ni calentar la máquina

// La lista sale del contrato: un estilo nuevo entra al QA sin tocar este archivo.
const contrato = JSON.parse(readFileSync(join(raiz, "..", "contracts", "video", "guion.schema.json"), "utf8"));
const todos = contrato.properties.estilo.enum;
const { $comment: _, ...casos } = JSON.parse(readFileSync(join(raiz, "src", "qa", "casos.json"), "utf8"));

const args = process.argv.slice(2);
const soloCaso = args.find((a) => a.startsWith("--caso="))?.slice(7);
const efecto = args.find((a) => a.startsWith("--efecto="))?.slice(9);
const tamano = args.find((a) => a.startsWith("--tamano="))?.slice(9);
const rutaGuiones = args.find((a) => a.startsWith("--guiones="))?.slice(10);
const pedidos = args.filter((a) => !a.startsWith("--"));
const malos = [...pedidos.filter((e) => !todos.includes(e)), ...(soloCaso && !casos[soloCaso] ? [soloCaso] : [])];
if (malos.length > 0) {
  console.error(`No existe: ${malos.join(", ")}\nEstilos: ${todos.join(", ")}\nCasos: ${Object.keys(casos).join(", ")}`);
  process.exit(2);
}

// Foto de mentira (degradado con textura): solo ocupa el lugar de una foto real.
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="700"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="#335"/><stop offset="1" stop-color="#c96"/></linearGradient></defs><rect width="900" height="700" fill="url(#g)"/><circle cx="450" cy="300" r="170" fill="#eda"/></svg>`;
const FOTO = { src: `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`, alt: "Foto de prueba" };
const armar = (estilo, caso, conFoto) => ({
  ...casos[caso], ...(efecto ? { efecto } : {}), ...(tamano ? { tamano_letra: tamano } : {}), estilo, formato: "reel_9x16", marca: "Fidalia",
  escenas: casos[caso].escenas.map((e) => (conFoto && e.tipo !== "cierre" ? { ...e, imagen: FOTO } : e)),
});

mkdirSync(salida, { recursive: true });
// Un solo servidor local para todas las pruebas: con uno por imagen (lo normal en Remotion), al abrir y cerrar tantos
// a veces una tipografía no llegaba y la corrida se caía.
const bundle = await empaquetado();
const TIPOS = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".ttf": "font/ttf", ".mp3": "audio/mpeg" };
const servidor = createServer((pedido, respuesta) => {
  const ruta = join(bundle, normalize(decodeURIComponent(new URL(pedido.url, "http://x").pathname)));
  if (!ruta.startsWith(bundle) || !existsSync(ruta) || !statSync(ruta).isFile()) return respuesta.writeHead(404).end();
  respuesta.writeHead(200, { "Content-Type": TIPOS[extname(ruta)] ?? "application/octet-stream" });
  createReadStream(ruta).pipe(respuesta);
});
await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
const serveUrl = `http://127.0.0.1:${servidor.address().port}/index.html`;
const chromiumOptions = opcionesChrome();
const navegador = await openBrowser("chrome", { chromiumOptions });
const pruebas = rutaGuiones ? JSON.parse(readFileSync(rutaGuiones, "utf8")) : (pedidos.length > 0 ? pedidos : todos).flatMap((estilo) =>
  (soloCaso ? [soloCaso] : Object.keys(casos)).flatMap((caso) => [false, true].map((conFoto) => ({ estilo, caso, conFoto }))),
);
const informe = [];

async function probar({ estilo, caso, conFoto, nombre = `${estilo}-${caso}${conFoto ? "-foto" : ""}${efecto ? `-${efecto}` : ""}${tamano ? `-${tamano}` : ""}`, guion = armar(estilo, caso, conFoto) }) {
  const inputProps = { guion };
  const fallos = await revisarGuion({ serveUrl, inputProps, chromiumOptions, puppeteerInstance: navegador, output: join(salida, `${nombre}.jpg`), scale: 0.35 });
  informe.push({ nombre, estilo, caso, conFoto, fallos });
  const lineas = fallos.map((f) => `\n        escena ${f.escena} (${f.tipoEscena}) · ${f.tipo} · ${f.detalle}`);
  console.log(`${lineas.length === 0 ? "bien " : "FALLA"} ${nombre}${lineas.join("")}`);
}

try {
  const cola = [...pruebas];
  await Promise.all(Array.from({ length: A_LA_VEZ }, async () => {
    for (let p = cola.shift(); p; p = cola.shift()) await probar(p);
  }));
} finally {
  await navegador.close({ silent: true });
  servidor.close();
}
writeFileSync(join(salida, "informe.json"), JSON.stringify(informe, null, 2));
const conFallos = informe.filter((p) => p.fallos.length > 0);
console.log(`\n${informe.length - conFallos.length} de ${informe.length} pruebas bien. Imágenes e informe: video/out/qa/`);
process.exit(conFallos.length > 0 ? 1 : 0);
