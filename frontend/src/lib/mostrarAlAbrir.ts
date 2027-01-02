/**
 * mostrarAlAbrir.ts — Al abrir una ficha plegable («Música del Reel», «Letras del Reel», «Personalizar»…) la pantalla
 * baja lo justo para mostrar lo que se abrió (pedido de Frank, 2027-01-01: abría hacia abajo y parecía que no pasaba nada).
 * Un solo oyente para toda la plataforma. Solo actúa cuando la persona la toca: si la abre el código, no mueve nada.
 */
const AIRE = 16;
/** Lo que pueden tapar abajo las barras fijas (acción principal, decisión en el celular). Igual que en botones.css. */
const BARRA = 100;

export function mostrarFicha(ficha: HTMLElement): void {
  const caja = ficha.getBoundingClientRect();
  const alto = window.innerHeight;
  if (caja.top >= 0 && caja.bottom <= alto - BARRA) return; // ya se ve entera
  const quieto = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  // Si entra, se muestra entera moviendo lo mínimo; si es más alta que la pantalla, su título queda arriba.
  const entra = caja.height <= alto - AIRE - BARRA;
  ficha.scrollIntoView({ block: entra ? "nearest" : "start", behavior: quieto ? "auto" : "smooth" });
}

/** Activa la regla en el documento; devuelve cómo apagarla. Con el teclado (Enter o espacio) también llega un «click». */
export function activarMostrarAlAbrir(doc: Document = document): () => void {
  const alTocar = (e: Event) => {
    const ficha = (e.target as Element | null)?.closest?.("summary")?.parentElement;
    if (!(ficha instanceof HTMLDetailsElement)) return;
    // El navegador la abre después del click: se mide en el cuadro siguiente, con el contenido ya puesto.
    requestAnimationFrame(() => requestAnimationFrame(() => { if (ficha.open) mostrarFicha(ficha); }));
  };
  doc.addEventListener("click", alTocar);
  return () => doc.removeEventListener("click", alTocar);
}
