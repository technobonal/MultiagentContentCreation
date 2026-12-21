// Corrección automática de un guion antes de su MP4 (lógica pura: quién mide entra por parámetro; ver revisar.mjs).
// Primero más tiempo, después letra más chica. Lo que no se pueda arreglar queda como fallo y la persona decide.
const FPS = 30;
const INTENTOS = 2;
const EXTRA_SEG = 1; // lo que gana una escena que no llegó a mostrar todo su texto
const ALARGUE_MAX = 3 * FPS; // el Reel nunca se alarga más que esto; pasado ese tope se achica la letra (pedido de Frank)
const ACHIQUE = 0.85;
// Los que mejor aguantan textos largos, para sugerir (nunca se cambia solo: el estilo lo eligió la persona).
const ESTILOS_AMPLIOS = ["poster_plano", "tipografia_cinetica", "cristal"];

export const esDatoFalso = (fallo) => fallo.tipo === "numero_distinto";

/** Copia del guion con sus escenas con fallos ajustadas: más tiempo si solo falta texto (y se puede), si no menos letra. */
export function ajustar(guion, { fallos, cuadros }, conTiempo, achique = ACHIQUE) {
  const escenas = guion.escenas.map((escena, i) => {
    const propios = fallos.filter((f) => f.escena === i + 1);
    if (propios.length === 0) return escena;
    if (conTiempo && propios.every((f) => f.tipo === "falta_texto")) return { ...escena, segundos: cuadros[i] / FPS + EXTRA_SEG };
    return { ...escena, letra: (escena.letra ?? 1) * achique };
  });
  return { ...guion, escenas };
}

/**
 * Corrige lo que se pueda en hasta INTENTOS vueltas y se queda con la mejor versión medida.
 * `medirGuion(guion)` devuelve { fallos, cuadros, total }. Un número que no es el del texto no se corrige: corta.
 */
export async function corregir(guion, medirGuion) {
  let mejor = { guion, ...(await medirGuion(guion)) };
  const tope = mejor.total + ALARGUE_MAX;
  let intentos = 0;
  let achique = ACHIQUE;
  while (intentos < INTENTOS && mejor.fallos.length > 0 && !mejor.fallos.some(esDatoFalso)) {
    intentos += 1;
    const probar = async (conTiempo) => {
      const nuevo = ajustar(mejor.guion, mejor, conTiempo, achique);
      return { guion: nuevo, ...(await medirGuion(nuevo)) };
    };
    let prueba = await probar(intentos === 1);
    if (prueba.total > tope) prueba = await probar(false);
    // Tiene que mejorar de verdad: un ajuste que no sirve no se queda, y la vuelta siguiente achica más.
    if (prueba.total <= tope && prueba.fallos.length < mejor.fallos.length) mejor = prueba;
    else if (prueba.guion.escenas.some((e) => e.letra)) achique *= ACHIQUE;
  }
  return { ...mejor, intentos };
}

/** El primer estilo amplio donde este mismo guion queda sin fallos (o undefined). */
export async function estiloSugerido(guion, medirGuion) {
  for (const estilo of ESTILOS_AMPLIOS.filter((e) => e !== guion.estilo)) {
    if ((await medirGuion({ ...guion, estilo })).fallos.length === 0) return estilo;
  }
  return undefined;
}
