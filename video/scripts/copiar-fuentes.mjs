// Copia las tipografías de templates/typography a public/plantillas/typography,
// la misma ruta que publica el frontend: así las escenas funcionan igual en los dos.
// templates/ es la única fuente de verdad: no editar las copias.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const destino = join(raiz, "video", "public", "plantillas", "typography");
for (const [carpeta, archivo] of [["inter", "Inter-Variable.ttf"], ["jetbrains-mono", "JetBrainsMono-Regular.ttf"], ["bebas-neue", "BebasNeue-Regular.ttf"], ["caveat-brush", "CaveatBrush-Regular.ttf"]]) {
  mkdirSync(join(destino, carpeta), { recursive: true });
  cpSync(join(raiz, "templates", "typography", carpeta, archivo), join(destino, carpeta, archivo));
}
console.log("Tipografías copiadas a video/public/plantillas/typography");
