/**
 * main.tsx — Punto de entrada: monta la aplicación React en #root.
 */
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";
import { App } from "./App.tsx";
import { VistaExportar } from "./lienzo/VistaExportar.tsx";
import { Puerta } from "./cuenta/Puerta.tsx";
import { esCatalogo, runDeExportar } from "./generar/navegacion.ts";
import { activarMostrarAlAbrir } from "./lib/mostrarAlAbrir.ts";

// DS3: el catálogo se carga aparte; la app no lo descarga si nadie lo abre.
const Catalogo = lazy(() => import("./catalogo/Catalogo.tsx"));

const raiz = document.getElementById("root");

// Sin contenedor no hay dónde montar: error claro en vez de una página en blanco.
if (!raiz) {
  throw new Error("No se encontró el elemento #root en index.html");
}

// P1: «#/exportar/<run_id>» es la vista sin interfaz que fotografía el backend para exportar el carrusel.
const exportar = runDeExportar(window.location.hash);

function Raiz() {
  if (exportar) return <VistaExportar runId={exportar} />;
  if (esCatalogo(window.location.hash)) {
    return (
      <Suspense fallback={null}>
        <Catalogo />
      </Suspense>
    );
  }
  return <Puerta>{(sesion) => <App sesion={sesion} />}</Puerta>;
}

// Toda ficha plegable muestra lo que abre, sin que haya que bajar a buscarlo.
activarMostrarAlAbrir();

createRoot(raiz).render(
  <StrictMode>
    <Raiz />
  </StrictMode>,
);