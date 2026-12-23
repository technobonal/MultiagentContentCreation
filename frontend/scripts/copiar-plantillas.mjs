/**
 * copiar-plantillas.mjs — Copia las plantillas SVG del catálogo y sus tipografías a frontend/public/plantillas/,
 * para que Vite las sirva igual en desarrollo y en build. Se ejecuta antes de dev y de build.
 * Las carpetas de origen (templates/) quedan como única fuente de verdad.
 */
import { cpSync, existsSync, mkdirSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Carpeta de este script, raíz del repo y destino dentro de public/.
const aqui = dirname(fileURLToPath(import.meta.url));
const raizRepo = resolve(aqui, "..", "..");
const destino = resolve(aqui, "..", "public", "plantillas");

// Todas las plantillas del catálogo: cada carpeta de templates/catalog con su template.svg.
const plantillas = readdirSync(resolve(raizRepo, "templates", "catalog"), { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => [`templates/catalog/${d.name}/template.svg`, `${d.name}/template.svg`]);

if (plantillas.length === 0) {
  console.error("[copiar-plantillas] No hay plantillas en templates/catalog");
  process.exit(1);
}

// Pares [origen relativo a la raíz del repo, destino relativo a public/plantillas].
const archivos = [
  ...plantillas,
  [
    "templates/typography/inter/Inter-Variable.ttf",
    "typography/inter/Inter-Variable.ttf",
  ],
  [
    "templates/typography/jetbrains-mono/JetBrainsMono-Regular.ttf",
    "typography/jetbrains-mono/JetBrainsMono-Regular.ttf",
  ],
  // PO1-d: tipografía de impacto del estilo Retro (OFL 1.1).
  [
    "templates/typography/bebas-neue/BebasNeue-Regular.ttf",
    "typography/bebas-neue/BebasNeue-Regular.ttf",
  ],
  // Letra gorda y redonda de los efectos con volumen (inflado, peluche, gelatina), OFL 1.1.
  [
    "templates/typography/fredoka/Fredoka-Variable.ttf",
    "typography/fredoka/Fredoka-Variable.ttf",
  ],
  // E9: letra de pincel del estilo «Garabato naif» del Reel (OFL 1.1).
  [
    "templates/typography/caveat-brush/CaveatBrush-Regular.ttf",
    "typography/caveat-brush/CaveatBrush-Regular.ttf",
  ],
];

// Un ciclo por archivo: si falta alguno se detiene con un mensaje claro.
for (const [origen, relativo] of archivos) {
  const desde = resolve(raizRepo, origen);

  // Un origen inexistente es un error de configuración: mejor fallar aquí que servir un 404 después.
  if (!existsSync(desde)) {
    console.error(`[copiar-plantillas] No existe el archivo de origen: ${desde}`);
    process.exit(1);
  }

  // Se crea la carpeta destino si no existe y se copia el archivo.
  const hacia = resolve(destino, relativo);
  mkdirSync(dirname(hacia), { recursive: true });
  cpSync(desde, hacia);
}

console.log(`[copiar-plantillas] ${archivos.length} archivos copiados a ${destino}`);

// S3: la biblioteca de sonido (CC0) que usa el reproductor de video. Fuente de verdad: video/public/sonido.
const sonido = resolve(raizRepo, "video", "public", "sonido");
if (!existsSync(sonido)) {
  console.error(`[copiar-plantillas] No existe la biblioteca de sonido: ${sonido}`);
  process.exit(1);
}
cpSync(sonido, resolve(aqui, "..", "public", "sonido"), { recursive: true });
console.log("[copiar-plantillas] biblioteca de sonido copiada a public/sonido");