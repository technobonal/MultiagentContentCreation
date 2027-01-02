/** UX2 · Lleva al paso que falta completar, lo resalta un momento y deja el cursor en su primer campo vacío (o en el primero). */
export function irAlPaso(selector: string): void {
  const paso = document.querySelector<HTMLElement>(selector);
  if (!paso) return;
  // UF4 · Lo que falta puede estar dentro de «Personalizar»: se abre para llegar.
  for (let d = paso.closest("details"); d; d = d.parentElement?.closest("details") ?? null) d.open = true;
  const quieto = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  paso.scrollIntoView({ block: "center", behavior: quieto ? "auto" : "smooth" });
  paso.classList.remove("paso-falta");
  void paso.offsetWidth; // reinicia la animación si se toca dos veces
  paso.classList.add("paso-falta");
  // Un radio enfocado con el teclado cambia con las flechas: se enfoca igual, pero nunca se elige por la persona.
  const campos = [...paso.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLButtonElement>(
    "input:not([type=file]):not([type=hidden]):not([disabled]), select:not([disabled]), button:not([disabled])")];
  (campos.find((c) => c.tagName === "INPUT" && c.value.trim() === "") ?? campos[0])?.focus({ preventScroll: true });
}
