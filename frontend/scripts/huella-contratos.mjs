/**
 * huella-contratos.mjs — Huella (sha256) de los contratos que la página lleva compilados (contracts/**\/*.schema.json).
 *
 * vite.config la incrusta en el build y el backend calcula la misma en `app/version.py` (GET /api/version): si no
 * coinciden, la pestaña es de una versión vieja y se recarga sola (en vez de cortar con «Evento inválido»).
 * Formato, igual en los dos lados: por cada archivo, en orden de ruta relativa con «/», «ruta\n» + texto con saltos
 * LF + «\n». Ejecutado directo, imprime la huella (lo usa el test del backend para comprobar que coinciden).
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

function esquemas(carpeta) {
  return readdirSync(carpeta, { withFileTypes: true }).flatMap((e) => {
    const ruta = join(carpeta, e.name);
    if (e.isDirectory()) return esquemas(ruta);
    return e.name.endsWith(".schema.json") ? [ruta] : [];
  });
}

export function huellaContratos(carpetaContratos) {
  const hash = createHash("sha256");
  const archivos = esquemas(carpetaContratos)
    .map((ruta) => ({ ruta, relativa: relative(carpetaContratos, ruta).split(sep).join("/") }))
    .sort((a, b) => (a.relativa < b.relativa ? -1 : a.relativa > b.relativa ? 1 : 0));
  for (const { ruta, relativa } of archivos) {
    hash.update(`${relativa}\n`);
    hash.update(readFileSync(ruta, "utf8").replace(/\r\n/g, "\n"));
    hash.update("\n");
  }
  return hash.digest("hex").slice(0, 16);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const aqui = dirname(fileURLToPath(import.meta.url));
  console.log(huellaContratos(process.argv[2] ?? resolve(aqui, "..", "..", "contracts")));
}
