/**
 * Aviso por código cuando el texto de una lección no enseña nada (pedido de Frank, 2026-12-09: de las 5 lecciones
 * aprobadas del revisor solo una era una lección real). No bloquea: avisa, y la persona decide.
 *
 * Una buena lección dice QUÉ HACER distinto y sirve para cualquier carrusel. Lo que no lo es:
 * un hallazgo copiado de un run puntual, una opinión sobre un run o un texto demasiado corto.
 */

// La lección que hoy funciona en el prompt del revisor: se muestra como ejemplo de cómo se escribe una.
export const EJEMPLO_LECCION =
  "Al respaldar una frase, copia la cita EXACTA de la fuente, letra por letra y sin parafrasear.";

const PALABRAS_MIN = 6;
const HALLAZGO_COPIADO = /^\s*problema abierto|la fuente no contiene/i;
const OPINION = /^\s*(me parec\S*|est[aá] (bien|buena?)|contenido correcto|ok\b|bien\b|correcto\b)/i;

export function avisoLeccion(texto: string): string | null {
  if (HALLAZGO_COPIADO.test(texto)) {
    return "Parece un problema copiado de una pieza: cuenta un caso, no dice qué hacer distinto la próxima vez.";
  }
  if (OPINION.test(texto)) {
    return "Parece una opinión sobre una pieza, no una instrucción para el agente.";
  }
  if (texto.trim().split(/\s+/).filter(Boolean).length < PALABRAS_MIN) {
    return "Es muy corta para enseñar algo: una buena lección dice qué hacer y cómo.";
  }
  return null;
}
