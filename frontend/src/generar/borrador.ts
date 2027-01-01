/**
 * El formulario guardado en el navegador. El borrador marca que lo que hay es a propósito (salió a mitad y vuelve, o
 * tocó «Hacer otra igual»): al abrir el formulario se respeta entero, sin la marca ni los cambios de una pieza nueva.
 */
import type { Pedido } from "./api.ts";

export const GUARDADO = "nuevo-carrusel"; // localStorage: la última elección
export const BORRADOR = "nuevo-carrusel-borrador"; // sessionStorage: salió a mitad (el ejemplo, versión nueva) y vuelve a lo suyo

export function guardarBorrador(pedido: Pedido): void {
  localStorage.setItem(GUARDADO, JSON.stringify(pedido));
  sessionStorage.setItem(BORRADOR, "1");
}
