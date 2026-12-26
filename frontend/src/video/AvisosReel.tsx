/**
 * AvisosReel.tsx — Lo que la revisión previa al MP4 encontró (texto cortado, encimado…), escena por escena.
 * El video se puede descargar igual: la persona decide. Sin avisos no se muestra nada.
 */
export function AvisosReel({ avisos, comoArreglarlo }: { avisos: readonly string[] | undefined; comoArreglarlo: string }) {
  if (!avisos?.length) return null;
  return (
    <div className="avisos-reel" role="status">
      <p className="avisos-reel-titulo">Mira esto antes de publicar</p>
      <ul>
        {avisos.map((a) => (
          <li key={a}>{a}</li>
        ))}
      </ul>
      <p>{comoArreglarlo}</p>
    </div>
  );
}
