/**
 * useLienzoDespejado.ts — True cuando la persona tiene que mirar la pieza para decidir: letrero, tarjeta y avatares se
 * retiran y no tapan ningún texto. Si re-verifica un slide vuelven a mostrar el trabajo, y se van tras unos segundos
 * sin novedades (el tiempo de leer el veredicto, que además queda en el panel).
 */
import { useEffect, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { esperaAprobacion } from "./aprobacion.ts";
import { tocaDecidir } from "./fase.ts";

export const MS_LEER_VEREDICTO = 6000;

export function useLienzoDespejado(estado: Estado): boolean {
  const trabajando = esperaAprobacion(estado) && !tocaDecidir(estado);
  // El seq cuyo veredicto ya se pudo leer: un evento nuevo lo deja viejo sin esperar otro render.
  const [leido, setLeido] = useState<number | null>(null);
  useEffect(() => {
    if (!trabajando) return;
    const id = setTimeout(() => setLeido(estado.ultimoSeq), MS_LEER_VEREDICTO);
    return () => clearTimeout(id);
  }, [trabajando, estado.ultimoSeq]);
  return tocaDecidir(estado) || (trabajando && leido === estado.ultimoSeq);
}
