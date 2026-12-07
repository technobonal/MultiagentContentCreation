/**
 * IconosPlataforma.tsx — Logos de Instagram y LinkedIn para los botones de descarga (P1).
 * Dibujados en SVG con los colores de marca: el glifo de Instagram con su degradado y el «in» de LinkedIn sobre su
 * azul (#0A66C2). Solo identifican el destino del archivo (uso permitido por las guías de marca); no se deforman ni
 * se recolorean. Decorativos: el nombre de la plataforma va siempre escrito al lado.
 */

export function IconoInstagram({ tamano = 24 }: { tamano?: number }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id="ig-degradado" cx="30%" cy="107%" r="150%">
          <stop offset="0" stopColor="#FDF497" />
          <stop offset="0.05" stopColor="#FDF497" />
          <stop offset="0.45" stopColor="#FD5949" />
          <stop offset="0.6" stopColor="#D6249F" />
          <stop offset="0.9" stopColor="#285AEB" />
        </radialGradient>
      </defs>
      <rect width="24" height="24" rx="6" fill="url(#ig-degradado)" />
      <rect x="5" y="5" width="14" height="14" rx="4.2" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.3" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="16.2" cy="7.8" r="1.05" fill="#fff" />
    </svg>
  );
}

export function IconoLinkedin({ tamano = 24 }: { tamano?: number }) {
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <rect width="24" height="24" rx="4" fill="#0A66C2" />
      <circle cx="7.1" cy="7.2" r="1.65" fill="#fff" />
      <rect x="5.7" y="9.7" width="2.8" height="8.6" fill="#fff" />
      <path
        d="M10.6 9.7h2.7v1.2c.4-.7 1.4-1.4 2.8-1.4 2.9 0 3.5 1.9 3.5 4.4v4.4h-2.8v-3.9c0-.9 0-2.1-1.3-2.1s-1.5 1-1.5 2.1v3.9h-2.8z"
        fill="#fff"
      />
    </svg>
  );
}
