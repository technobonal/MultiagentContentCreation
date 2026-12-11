// Configuración de Vite: React, acceso a contracts/ y proxy hacia el backend.
// La plantilla SVG y las tipografías llegan por public/plantillas, que llena
// scripts/copiar-plantillas.mjs antes de dev y build.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";
// Script .mjs compartido con el test del backend (tests/test_version.py), que comprueba que da la misma huella.
import { huellaContratos } from "./scripts/huella-contratos.mjs";

export default defineConfig({
  plugins: [react()],
  // RM1-b: las escenas de video viven en video/src (el mismo código que hace el render del MP4).
  // `dedupe` obliga a usar una sola copia de React y de Remotion: la del frontend.
  resolve: {
    alias: { "@video": fileURLToPath(new URL("../video/src", import.meta.url)) },
    dedupe: ["react", "react-dom", "remotion", "@remotion/transitions", "@remotion/fonts"],
  },
  // Huella de los contratos compilados: si el servidor publica otra, la pestaña se recarga sola (lib/version.ts).
  define: {
    __HUELLA_CONTRATOS__: JSON.stringify(huellaContratos(fileURLToPath(new URL("../contracts", import.meta.url)))),
  },
  server: {
    // import.meta.glob de grabacion.ts lee contracts/recordings, fuera de frontend/:
    // el servidor de desarrollo debe poder servir la carpeta superior.
    fs: { allow: [".."] },
    // Las llamadas a /api van al backend (uvicorn en el puerto 8000): sin CORS en desarrollo
    // y con el mismo origen que tendrá el despliegue con Nginx.
    proxy: {
      "/api": {
        // 127.0.0.1 y no "localhost": Node puede resolver localhost a ::1 (IPv6)
        // y uvicorn escucha en IPv4, lo que daría ECONNREFUSED.
        target: "http://127.0.0.1:8000",
        changeOrigin: true,
      },
    },
  },
});