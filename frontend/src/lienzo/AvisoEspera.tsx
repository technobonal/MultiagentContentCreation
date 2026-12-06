/**
 * AvisoEspera.tsx — Aviso «esperando al servidor» cuando un run en vivo lleva unos segundos sin eventos.
 * Cuenta el silencio desde el último `seq` recibido; cualquier evento nuevo reinicia la cuenta.
 */
import { useEffect, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { agenteEnSilencio, puedeEstarEsperando, SILENCIO_MIN_SEG, textoEspera } from "./espera.ts";

/**
 * True cuando el run en vivo lleva al menos SILENCIO_MIN_SEG sin eventos. Cambia una sola vez por silencio
 * (no cada segundo), así quien lo use no se vuelve a dibujar a cada tic. `habilitado` false = siempre false.
 */
export function useSilencioLargo(estado: Estado, habilitado = true): boolean {
  const activo = habilitado && puedeEstarEsperando(estado);
  const [largo, setLargo] = useState(false);
  useEffect(() => {
    setLargo(false);
    if (!activo) return;
    const id = setTimeout(() => setLargo(true), SILENCIO_MIN_SEG * 1000);
    return () => clearTimeout(id);
  }, [activo, estado.ultimoSeq]);
  return largo;
}

export function AvisoEspera({ estado }: { estado: Estado }) {
  const activo = puedeEstarEsperando(estado);
  const [segundos, setSegundos] = useState(0);

  useEffect(() => {
    setSegundos(0);
    if (!activo) return;
    const desde = Date.now();
    const id = setInterval(() => setSegundos((Date.now() - desde) / 1000), 1000);
    return () => clearInterval(id);
  }, [activo, estado.ultimoSeq]);

  const texto = activo ? textoEspera(segundos, agenteEnSilencio(estado)) : null;
  if (texto === null) return null;
  return (
    <p className="aviso-espera" role="status" title={texto}>
      {texto}
    </p>
  );
}
