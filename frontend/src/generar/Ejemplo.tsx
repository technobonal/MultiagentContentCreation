/**
 * Ejemplo.tsx — E1 · Un ejemplo de un toque: ver cómo trabaja Fidalia antes de subir nada.
 *
 * Es una grabación (contracts/recordings/ejemplo_huerta.json): no gasta cupo ni llama al servidor, y la tarjeta lo dice.
 * Cuenta lo que hace distinta a la plataforma: el revisor frena una cifra que el documento no dice.
 */
import type { Estado } from "../timeline/types.ts";
import { HASH_EJEMPLO } from "./navegacion.ts";

export const GRABACION_EJEMPLO = "ejemplo_huerta";

/** El acceso, junto a «Tu documento»: ahí es donde se frena quien todavía no tiene uno a mano. */
export function VerEjemplo({ primeraVez, alSalir }: { primeraVez: boolean; alSalir: () => void }) {
  return (
    <a className={primeraVez ? "ver-ejemplo ver-ejemplo-grande" : "ver-ejemplo"} href={HASH_EJEMPLO} onClick={alSalir}>
      <span className="ver-ejemplo-icono" aria-hidden="true">▶</span>
      <span>
        <strong>Mira un ejemplo</strong>
        <span className="ver-ejemplo-ayuda">Menos de un minuto, sin subir nada</span>
      </span>
    </a>
  );
}

/** Qué está pasando, en palabras de todos los días. */
export function relato(estado: Estado): { titulo: string; texto: string; tono: "normal" | "freno" | "bien" } {
  if (estado.final) {
    const { afirmaciones_respaldadas: bien, afirmaciones_totales: total } = estado.final.sello;
    return { tono: "bien", titulo: "Listo para publicar", texto: `${bien} de ${total} datos salen del documento. Ahora hazlo con el tuyo.` };
  }
  const hallazgos = Object.values(estado.hallazgos);
  if (hallazgos.some((h) => h.estado === "abierto")) {
    return { tono: "freno", titulo: "¡Alto! El documento no dice eso", texto: "El slide dice 12 horas de sol, pero el documento dice 6. El revisor lo frenó y ya se está corrigiendo." };
  }
  if (hallazgos.length > 0) {
    return { tono: "bien", titulo: "Dato corregido", texto: "Ahora dice 6 horas, igual que el documento. El revisor sigue con los demás." };
  }
  if (Object.keys(estado.ledger).length > 0) {
    return { tono: "normal", titulo: "El revisor compara", texto: "Busca cada dato en el documento antes de que tú lo publiques." };
  }
  return { tono: "normal", titulo: "De un documento a un carrusel", texto: "Cuatro agentes leen una guía sobre huertas y arman seis slides. Mira cómo aparecen." };
}

export function TarjetaEjemplo({ estado, onCrear, onRepetir }: { estado: Estado; onCrear: () => void; onRepetir: () => void }) {
  const { titulo, texto, tono } = relato(estado);
  return (
    <section className="tarjeta-ejemplo" data-tono={tono} aria-label="Qué está pasando en el ejemplo">
      <div aria-live="polite">
        <h2>{titulo}</h2>
        <p>{texto}</p>
      </div>
      <button type="button" className={estado.final ? "boton boton-primario" : "boton"} onClick={onCrear}>
        Crear el mío
      </button>
      {estado.final && <button type="button" className="boton boton--sutil" onClick={onRepetir}>Ver de nuevo</button>}
      <p className="tarjeta-ejemplo-nota">Es una demostración grabada, con un texto escrito por Fidalia.</p>
    </section>
  );
}
