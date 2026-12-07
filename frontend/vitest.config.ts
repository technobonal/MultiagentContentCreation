// Configuración de Vitest separada de vite.config.ts: las pruebas no cargan los plugins de build.
// Sí definen la huella de los contratos, igual que el build (lib/version.ts).
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { huellaContratos } from "./scripts/huella-contratos.mjs";

export default defineConfig({
  define: {
    __HUELLA_CONTRATOS__: JSON.stringify(huellaContratos(fileURLToPath(new URL("../contracts", import.meta.url)))),
  },
});
