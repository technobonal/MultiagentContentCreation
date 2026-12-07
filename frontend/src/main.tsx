/**
 * main.tsx — Punto de entrada: monta la aplicación React en #root.
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { App } from "./App.tsx";
import { VistaExportar } from "./lienzo/VistaExportar.tsx";
import { runDeExportar } from "./generar/navegacion.ts";

const raiz = document.getElementById("root");

// Sin contenedor no hay dónde montar: error claro en vez de una página en blanco.
if (!raiz) {
  throw new Error("No se encontró el elemento #root en index.html");
}

// P1: «#/exportar/<run_id>» es la vista sin interfaz que fotografía el backend para exportar el carrusel.
const exportar = runDeExportar(window.location.hash);

createRoot(raiz).render(
  <StrictMode>{exportar ? <VistaExportar runId={exportar} /> : <App />}</StrictMode>,
);