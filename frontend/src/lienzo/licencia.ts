/**
 * licencia.ts — La licencia que se muestra al público: en la pieza y en el texto para publicar. «Uso interno» describe el
 * documento para quien trabaja con él; en una publicación se lee como un error, así que no se muestra. Sigue en el reporte.
 */
export function licenciaPublica(licencia: string | undefined): string {
  const limpia = (licencia ?? "").replace(/\s+/g, " ").trim();
  return limpia.toLowerCase() === "uso interno" ? "" : limpia;
}
