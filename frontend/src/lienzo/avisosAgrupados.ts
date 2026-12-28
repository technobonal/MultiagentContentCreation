/**
 * avisosAgrupados.ts — Junta los avisos de una ráfaga para no repintar la pantalla una vez por evento.
 *
 * Al abrir una pieza terminada, el servidor manda todos sus eventos juntos (más de cien). Cada uno repintaba la pantalla
 * entera y React cortaba al pasar los 50 repintados encadenados («Maximum update depth exceeded»). Los primeros avisos
 * pasan enseguida, uno por uno: en una pieza que se arma en vivo cada evento conserva su animación. Si llegan más
 * dentro de la misma ventana, se avisa una sola vez por cuadro. El último siempre se avisa.
 */
const VENTANA_MS = 100;
/** Avisos inmediatos por ventana; bien por debajo del tope de React. */
const INMEDIATOS = 10;
const CUADRO_MS = 16;

/** Se suscribe con `suscribir` y llama a `aviso` agrupando las ráfagas. Devuelve cómo darse de baja. */
export function suscribirAgrupado(suscribir: (aviso: () => void) => () => void, aviso: () => void): () => void {
  let inicio = -Infinity;
  let enVentana = 0;
  let pendiente: ReturnType<typeof setTimeout> | null = null;
  const baja = suscribir(() => {
    if (pendiente !== null) return; // ya hay un aviso en camino: va a leer lo último
    const ahora = performance.now();
    if (ahora - inicio > VENTANA_MS) {
      inicio = ahora;
      enVentana = 0;
    }
    enVentana += 1;
    if (enVentana <= INMEDIATOS) return aviso();
    pendiente = setTimeout(() => {
      pendiente = null;
      aviso();
    }, CUADRO_MS);
  });
  return () => {
    baja();
    if (pendiente !== null) clearTimeout(pendiente);
  };
}
