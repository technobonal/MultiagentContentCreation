/* Columna fija solo si entra (2026-12-22, pedido de Frank: «el scroll se queda pegado y a veces no baja»).
   Antes la columna «Diseño» era fija con su propio scroll interno y `overscroll-behavior: contain`: con el ratón
   encima, la rueda movía la columna y, al llegar a su final, no pasaba a la página. Dos scrolls anidados son una
   trampa. Ahora hay UN solo scroll: la columna queda fija mientras entra entera en la ventana (junto a la barra del
   ▶) y, cuando no entra (p. ej. con «Slides extra» abierto), se desplaza con la página como cualquier bloque. */
import { useCallback, useRef } from "react";

const MARGEN = 32; // aire arriba y abajo (2 × --esp-4)
const BARRA_POR_DEFECTO = 140; // alto de la barra fija del ▶ si todavía no está en la página

/** true si un bloque de `alto` px entra en la ventana dejando libre la barra fija de abajo. */
export function cabeEnVentana(alto: number, altoVentana: number, altoBarra: number): boolean {
  return alto + MARGEN + altoBarra <= altoVentana;
}

/** Ref para el bloque: le pone `data-cabe="si"|"no"` y lo actualiza al cambiar su alto o el de la ventana. */
export function useFijoSiCabe<T extends HTMLElement>(): (el: T | null) => void {
  const limpiar = useRef<(() => void) | null>(null);
  return useCallback((el: T | null) => {
    limpiar.current?.();
    limpiar.current = null;
    if (!el) return;
    const medir = () => {
      const barra = document.querySelector<HTMLElement>(".accion-principal")?.offsetHeight ?? BARRA_POR_DEFECTO;
      el.dataset.cabe = cabeEnVentana(el.scrollHeight, window.innerHeight, barra) ? "si" : "no";
    };
    medir();
    window.addEventListener("resize", medir);
    const observador = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(medir);
    observador?.observe(el);
    limpiar.current = () => {
      window.removeEventListener("resize", medir);
      observador?.disconnect();
    };
  }, []);
}
