// Copia las tipografías de templates/typography a public/plantillas/typography,
// la misma ruta que publica el frontend: así las escenas funcionan igual en los dos.
// templates/ es la única fuente de verdad: no editar las copias.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const destino = join(raiz, "video", "public", "plantillas", "typography");
for (const [carpeta, archivo] of [["inter", "Inter-Variable.ttf"], ["jetbrains-mono", "JetBrainsMono-Regular.ttf"], ["bebas-neue", "BebasNeue-Regular.ttf"], ["caveat-brush", "CaveatBrush-Regular.ttf"], ["fredoka", "Fredoka-Variable.ttf"]]) {
  mkdirSync(join(destino, carpeta), { recursive: true });
  cpSync(join(raiz, "templates", "typography", carpeta, archivo), join(destino, carpeta, archivo));
}
// Poses de Kira para el video promocional (la fuente de verdad es frontend/src/lienzo/mascota).
const mascota = join(raiz, "video", "public", "plantillas", "mascota");
mkdirSync(mascota, { recursive: true });
for (const pose of ["lupa", "piensa", "sorpresa", "duda", "lista", "senala", "sello"]) {
  cpSync(join(raiz, "frontend", "src", "lienzo", "mascota", `kira_${pose}.webp`), join(mascota, `kira_${pose}.webp`));
}
console.log("Tipografías y poses de Kira copiadas a video/public/plantillas");
