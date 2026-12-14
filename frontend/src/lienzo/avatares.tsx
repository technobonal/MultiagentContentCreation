// ---------------------------------------------------------------------------
// avatares.tsx — Avatares originales de los agentes (SVG propio, sin imágenes).
// Cada uno es un personaje geométrico con su color y su herramienta:
// brújula (estratega), pluma (redactor), pincel (director de arte), lupa (revisor),
// ojo (crítico visual), sello de aprobar (humano) y engranaje (sistema).
// Las animaciones (flotar, parpadear, mover la herramienta) viven en style.css.
// ---------------------------------------------------------------------------

// Agentes que tienen avatar, en el orden de la fila de reposo.
export const AGENTES_AVATAR: readonly string[] = [
  "estratega",
  "redactor",
  "director_arte",
  "critico_visual",
  "revisor",
  "asesor",
  "humano",
  "sistema",
];

// PO1-c · Fila del póster: UN Director creativo, el de arte, el revisor y la persona (el sistema aparece al actuar).
export const AGENTES_AVATAR_POSTER: readonly string[] = ["director_creativo", "director_arte", "revisor", "humano", "sistema"];

// Color propio de cada agente (se aplica con currentColor).
export const COLOR_AGENTE: Readonly<Record<string, string>> = {
  estratega: "#A78BFA",
  redactor: "#38BDF8",
  director_arte: "#F472B6",
  revisor: "#FBBF24",
  asesor: "#2DD4BF",
  critico_visual: "#FB923C",
  humano: "#4ADE80",
  sistema: "#94A3B8",
  // RM1-d · Director creativo (video y póster): UN agente; cambia de herramienta según la especialidad que ejerce.
  director_creativo: "#E879F9",
};

// Color de respaldo para un agente desconocido.
const COLOR_RESPALDO = "#38BDF8";

// Dibuja la herramienta de un agente en la esquina inferior derecha del personaje.
function Herramienta({ agente }: { agente: string }) {
  switch (agente) {
    case "estratega":
      // Brújula: círculo con aguja.
      return (
        <g className="herramienta">
          <circle cx="39" cy="38" r="6.5" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
          <path d="M39 33 L41 38 L39 43 L37 38 Z" fill="currentColor" />
        </g>
      );
    case "redactor":
      // Pluma: cuerpo diagonal con la punta clara.
      return (
        <g className="herramienta">
          <path d="M34 46 L36 40 L44 32 L47 35 L39 43 Z" fill="currentColor" />
          <path d="M34 46 L36 40 L39 43 Z" fill="#F8FAFC" />
        </g>
      );
    case "director_arte":
      // Pincel: mango diagonal y punta de pintura.
      return (
        <g className="herramienta">
          <line x1="35" y1="45" x2="43" y2="34" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
          <circle cx="44.5" cy="32" r="3.5" fill="#F8FAFC" />
        </g>
      );
    case "revisor":
      // Lupa: lente y mango.
      return (
        <g className="herramienta">
          <circle cx="39" cy="37" r="5.5" fill="#0F172A" stroke="currentColor" strokeWidth="2.5" />
          <line x1="43" y1="41" x2="47" y2="45" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </g>
      );
    case "humano":
      // Sello de aprobar: disco con visto.
      return (
        <g className="herramienta">
          <circle cx="40" cy="38" r="7" fill="currentColor" />
          <path d="M36.5 38 L39 41 L44 35" stroke="#0F172A" strokeWidth="2.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "asesor":
      // Balanza: criterio y segunda opinión (fiel con dos platos).
      return (
        <g className="herramienta">
          <line x1="40" y1="31" x2="40" y2="45" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <line x1="34" y1="33" x2="46" y2="33" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          <path d="M34 33 L32 38 L36 38 Z" fill="currentColor" />
          <path d="M46 33 L44 38 L48 38 Z" fill="currentColor" />
        </g>
      );
    case "critico_visual":
      // Ojo: mira las fotos antes de elegir.
      return (
        <g className="herramienta">
          <path d="M32 38 Q40 30 48 38 Q40 46 32 38 Z" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
          <circle cx="40" cy="38" r="2.8" fill="currentColor" />
        </g>
      );
    case "sistema":
      // Engranaje: aro con dientes (trazo punteado) y centro.
      return (
        <g className="herramienta">
          <circle cx="40" cy="38" r="6" fill="none" stroke="currentColor" strokeWidth="4" strokeDasharray="2.4 2.4" />
          <circle cx="40" cy="38" r="3" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
        </g>
      );
    // --- Herramientas de las 6 especialidades del Director creativo (mismo personaje, otra herramienta) ---
    case "retencion":
      // Imán: atrapa la atención en el primer segundo.
      return (
        <g className="herramienta">
          <path d="M35 32 V38 A5 5 0 0 0 45 38 V32" fill="none" stroke="currentColor" strokeWidth="3.2" />
          <rect x="33.4" y="30.5" width="3.2" height="3" fill="#F8FAFC" />
          <rect x="43.4" y="30.5" width="3.2" height="3" fill="#F8FAFC" />
        </g>
      );
    case "guion":
      // Claqueta: el orden de las escenas.
      return (
        <g className="herramienta">
          <rect x="33" y="36" width="14" height="9" rx="1.5" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
          <path d="M33 35 L46 31.5 L47 34.5 L34 38 Z" fill="currentColor" />
          <path d="M37 34 L38.5 36.8 M41 32.9 L42.5 35.7" stroke="#0F172A" strokeWidth="1.4" />
        </g>
      );
    case "motion":
      // Líneas de velocidad con una flecha: el movimiento.
      return (
        <g className="herramienta">
          <path d="M32 34 H41 M34 38.5 H44 M32 43 H41" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M43 34.5 L47.5 38.5 L43 42.5" fill="none" stroke="#F8FAFC" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "ritmo":
      // Nota musical: el pulso del video.
      return (
        <g className="herramienta">
          <circle cx="37" cy="43" r="3.2" fill="currentColor" />
          <path d="M40 43 V31.5 L46 33.5 V37" stroke="currentColor" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    // --- Especialidades del Director del póster que no comparte con el video ---
    case "mensaje":
      // Megáfono: UN mensaje que se oye primero.
      return (
        <g className="herramienta">
          <path d="M33 36 L43 31 V45 L33 40 Z" fill="currentColor" />
          <rect x="31" y="36" width="3" height="4" rx="1" fill="#F8FAFC" />
          <path d="M45.5 34.5 Q47.5 38 45.5 41.5" stroke="#F8FAFC" strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
      );
    case "redaccion":
      // Pluma: la misma del redactor, ahora en la mano del Director.
      return (
        <g className="herramienta">
          <path d="M34 46 L36 40 L44 32 L47 35 L39 43 Z" fill="currentColor" />
          <path d="M34 46 L36 40 L39 43 Z" fill="#F8FAFC" />
        </g>
      );
    case "datos":
      // Calendario con visto: fecha y lugar copiados de la fuente.
      return (
        <g className="herramienta">
          <rect x="32" y="32" width="15" height="13" rx="2" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
          <rect x="32" y="32" width="15" height="3.5" fill="currentColor" />
          <path d="M35.5 39.5 L38.5 42 L43.5 37" stroke="#F8FAFC" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case "jerarquia":
      // Barras de mayor a menor: qué se lee primero.
      return (
        <g className="herramienta">
          <rect x="32" y="32" width="15" height="3.4" rx="1.2" fill="currentColor" />
          <rect x="32" y="37.3" width="11" height="3" rx="1.2" fill="#F8FAFC" />
          <rect x="32" y="42.2" width="7" height="2.6" rx="1.2" fill="currentColor" opacity="0.7" />
        </g>
      );
    case "plataforma":
      // Teléfono vertical 9:16: donde se ve el Reel.
      return (
        <g className="herramienta">
          <rect x="35" y="30" width="10" height="16" rx="2" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
          <rect x="37.2" y="32.6" width="5.6" height="9.6" rx="0.8" fill="currentColor" opacity="0.55" />
        </g>
      );
    case "accesibilidad":
      // Subtítulos «CC»: que se entienda sin sonido.
      return (
        <g className="herramienta">
          <rect x="31.5" y="32" width="16" height="11" rx="2.5" fill="#0F172A" stroke="currentColor" strokeWidth="2" />
          <path d="M38 35.3 A2.4 2.4 0 1 0 38 39.7 M44.3 35.3 A2.4 2.4 0 1 0 44.3 39.7" fill="none" stroke="#F8FAFC" strokeWidth="1.6" strokeLinecap="round" />
        </g>
      );
    default:
      // Agente desconocido: sin herramienta.
      return null;
  }
}

// Avatar completo de un agente; `tamano` es el lado en px. `herramienta` cambia solo lo que tiene en la mano
// (el Director creativo es un agente con seis especialidades: misma cara y color, otra herramienta).
export function Avatar({ agente, tamano = 44, herramienta }: { agente: string; tamano?: number; herramienta?: string }) {
  const color = COLOR_AGENTE[agente] ?? COLOR_RESPALDO;
  // El humano tiene la cabeza más redonda que los robots.
  const radio = agente === "humano" ? 16 : 10;

  return (
    <svg viewBox="0 0 48 48" width={tamano} height={tamano} style={{ color }} aria-hidden="true">
      {/* Antena. */}
      <line x1="24" y1="6" x2="24" y2="11" stroke="currentColor" strokeWidth="2" />
      <circle cx="24" cy="5" r="3" fill="currentColor" />

      {/* Cabeza. */}
      <rect x="8" y="11" width="32" height="26" rx={radio} fill="#0F172A" stroke="currentColor" strokeWidth="2.5" />

      {/* Ojos (parpadean por CSS). */}
      <circle className="ojo" cx="18" cy="23" r="3" fill="currentColor" />
      <circle className="ojo" cx="30" cy="23" r="3" fill="currentColor" />

      {/* Sonrisa. */}
      <path d="M18 30 Q24 34 30 30" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />

      {/* Herramienta propia del agente. */}
      <Herramienta agente={herramienta ?? agente} />
    </svg>
  );
}