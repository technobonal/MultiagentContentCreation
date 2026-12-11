// Copia las tipografías de templates/typography a public/fuentes.
// templates/ es la única fuente de verdad: no editar las copias.
import { cpSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const destino = join(raiz, "video", "public", "fuentes");
mkdirSync(destino, { recursive: true });
cpSync(join(raiz, "templates", "typography", "inter", "Inter-Variable.ttf"), join(destino, "Inter-Variable.ttf"));
cpSync(join(raiz, "templates", "typography", "jetbrains-mono", "JetBrainsMono-Regular.ttf"), join(destino, "JetBrainsMono-Regular.ttf"));
console.log("Tipografías copiadas a video/public/fuentes");
