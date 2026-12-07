/**
 * PanelDescarga.tsx — P1 · Descargar el carrusel aprobado, listo para cada plataforma.
 *
 * Design thinking: la persona no elige «ZIP o PDF» (eso es técnico): elige DÓNDE lo va a publicar. Cada destino es
 * una tarjeta con el logo de la plataforma, un teléfono que muestra cómo se verá, y el formato exacto debajo:
 *   · Instagram → un PNG de 1080×1350 (4:5) por slide, en un ZIP (Instagram sube imágenes sueltas).
 *   · LinkedIn  → un PDF de una página por slide, 4:5 (en LinkedIn un carrusel se sube como documento).
 * El backend comprueba antes de entregar que cumple lo que acepta cada una (2 a 20 slides, 1080×1350, RGB).
 * Aparece solo con el run aprobado (mismas reglas que `app/render/exportar.py`).
 * System design (SPEC §11): las tarjetas son botones grandes del sistema (radio de tarjeta, foco visible,
 * `aria-busy` con el indicador «trabajando»); una sola descarga a la vez.
 */
import { useState, type ReactNode } from "react";
import type { Estado } from "../timeline/types.ts";
import { IconoInstagram, IconoLinkedin } from "./IconosPlataforma.tsx";
import { textoParaPublicar } from "./textoPublicar.ts";

const EXPORTABLES = new Set(["aprobada", "aprobada_con_advertencias", "aprobada_sin_visto_bueno"]);

export function esExportable(estadoFinal: string | undefined): boolean {
  return estadoFinal !== undefined && EXPORTABLES.has(estadoFinal);
}

export type Plataforma = "instagram" | "linkedin";
type Formato = "zip" | "pdf";
type Llamar = (url: string) => Promise<Response>;

interface Destino {
  readonly plataforma: Plataforma;
  readonly nombre: string;
  readonly tipo: string; // cómo lo llama la plataforma
  readonly formato: Formato;
  readonly detalle: string; // el formato exacto, para quien quiera saberlo
  readonly icono: ReactNode;
}

export const DESTINOS: readonly Destino[] = [
  {
    plataforma: "instagram",
    nombre: "Instagram",
    tipo: "Carrusel",
    formato: "zip",
    detalle: "Carrusel · imágenes PNG\n1080×1350 px (4:5)",
    icono: <IconoInstagram />,
  },
  {
    plataforma: "linkedin",
    nombre: "LinkedIn",
    tipo: "Documento",
    formato: "pdf",
    detalle: "Documento · PDF\n1080×1350 px (4:5)",
    icono: <IconoLinkedin />,
  },
];

/** Nombre del archivo: dice para qué plataforma es, así no se confunden en la carpeta de descargas. */
export function nombreArchivo(runId: string, destino: Destino): string {
  return `carrusel-${runId}-${destino.plataforma}.${destino.formato}`;
}

/** Pide el archivo y lo baja con su nombre; devuelve el motivo si el servidor no pudo armarlo. */
export async function descargar(
  runId: string,
  formato: Formato,
  nombre: string = `carrusel-${runId}.${formato}`,
  llamar: Llamar = fetch,
): Promise<string | null> {
  let r: Response;
  try {
    r = await llamar(`/api/runs/${encodeURIComponent(runId)}/exportar?formato=${formato}`);
  } catch {
    return "No hay conexión con el servidor.";
  }
  if (!r.ok) {
    const cuerpo = (await r.json().catch(() => null)) as { detail?: unknown } | null;
    return typeof cuerpo?.detail === "string" ? cuerpo.detail : `El servidor respondió ${r.status}.`;
  }
  const url = URL.createObjectURL(await r.blob());
  const enlace = document.createElement("a");
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return null;
}

/** El teléfono de la tarjeta: barra con el logo y una pantalla 4:5 con los puntos del carrusel o las páginas. */
function Telefono({ destino, paginas }: { destino: Destino; paginas: number }) {
  return (
    <span className={`telefono telefono--${destino.plataforma}`} aria-hidden="true">
      <span className="telefono-barra">
        {destino.icono}
        <span className="telefono-linea" />
      </span>
      <span className="telefono-pantalla">
        <span className="telefono-slide">
          <span className="telefono-titulo" />
          <span className="telefono-texto" />
          <span className="telefono-texto telefono-texto--corto" />
        </span>
        {destino.plataforma === "instagram" ? (
          <span className="telefono-puntos">
            <i className="activo" />
            <i />
            <i />
            <i />
            <i />
          </span>
        ) : (
          <span className="telefono-paginas">1 / {paginas}</span>
        )}
      </span>
    </span>
  );
}

export function PanelDescarga({ estado, runId }: { estado: Estado; runId: string }) {
  const [bajando, setBajando] = useState<Plataforma | null>(null);
  const [listo, setListo] = useState<Plataforma | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!esExportable(estado.final?.estado_final)) return null;
  // Slides del carrusel según el run (el de fuentes no tiene textos del redactor: contar textos daba uno menos).
  const paginas = estado.run?.num_slides ?? Math.max(Object.keys(estado.lienzo.textos).length, 1);

  async function bajar(destino: Destino) {
    setError(null);
    setListo(null);
    setBajando(destino.plataforma);
    const motivo = await descargar(runId, destino.formato, nombreArchivo(runId, destino));
    setBajando(null);
    if (motivo) setError(motivo);
    else setListo(destino.plataforma);
  }

  return (
    <section className="panel-descarga" aria-labelledby="titulo-descarga">
      <h2 id="titulo-descarga">Descargar para publicar</h2>
      <p className="panel-descarga-ayuda">Elegí dónde lo vas a subir: el archivo sale con el formato que pide esa red.</p>
      <div className="destinos">
        {DESTINOS.map((d) => (
          <button
            key={d.plataforma}
            type="button"
            className="destino"
            aria-busy={bajando === d.plataforma}
            disabled={bajando !== null}
            onClick={() => void bajar(d)}
            aria-label={`Descargar para ${d.nombre} (${d.tipo})`}
            aria-describedby={`destino-${d.plataforma}`}
          >
            <Telefono destino={d} paginas={paginas} />
            <span className="destino-nombre">{d.nombre}</span>
            <span className="destino-detalle" id={`destino-${d.plataforma}`}>
              {d.detalle}
            </span>
            <span className="destino-accion">
              {bajando === d.plataforma ? "Preparando…" : listo === d.plataforma ? "✓ Descargado" : "⬇ Descargar"}
            </span>
          </button>
        ))}
      </div>
      {error && (
        <p role="alert" className="panel-aprobacion-errores">
          {error}
        </p>
      )}
      <TextoParaPublicar estado={estado} />
    </section>
  );
}

/** Copia al portapapeles; devuelve si pudo (sin permiso o sin API, la persona puede seleccionar el texto a mano). */
async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    return false;
  }
}

function BotonCopiar({ texto, etiqueta }: { texto: string; etiqueta: string }) {
  const [hecho, setHecho] = useState<"si" | "no" | null>(null);
  return (
    <button
      type="button"
      className="boton boton--secundaria boton--chico"
      aria-label={`Copiar ${etiqueta}`}
      onClick={() => void copiar(texto).then((ok) => setHecho(ok ? "si" : "no"))}
      onBlur={() => setHecho(null)}
    >
      {hecho === "si" ? "✓ Copiado" : hecho === "no" ? "Seleccioná y copiá" : "📋 Copiar"}
    </button>
  );
}

/**
 * «Texto para publicar»: lo que va junto al carrusel en cada red, listo para copiar. Sale de los textos verificados
 * del carrusel (textoPublicar.ts): no agrega nada que la fuente no diga. Se muestra como texto (no un campo
 * editable): se corrige en el carrusel, y así la recarga por versión no lo toma por algo a medio escribir.
 */
function TextoParaPublicar({ estado }: { estado: Estado }) {
  const [red, setRed] = useState<Plataforma>("instagram");
  const texto = textoParaPublicar(estado, red);
  return (
    <div className="texto-publicar">
      <div className="texto-publicar-cabeza">
        <h3>Texto para publicar</h3>
        <div className="segmentado" role="tablist" aria-label="Red">
          {DESTINOS.map((d) => (
            <button
              key={d.plataforma}
              type="button"
              role="tab"
              aria-selected={red === d.plataforma}
              className={red === d.plataforma ? "segmentado-opcion activa" : "segmentado-opcion"}
              onClick={() => setRed(d.plataforma)}
            >
              {d.icono}
              {d.nombre}
            </button>
          ))}
        </div>
      </div>
      {texto.titulo && (
        <div className="texto-publicar-campo">
          <div className="texto-publicar-fila">
            <span className="texto-publicar-etiqueta">Título del documento</span>
            <BotonCopiar texto={texto.titulo} etiqueta="el título" />
          </div>
          <p className="texto-publicar-valor">{texto.titulo}</p>
        </div>
      )}
      <div className="texto-publicar-campo">
        <div className="texto-publicar-fila">
          <span className="texto-publicar-etiqueta">Descripción</span>
          <BotonCopiar texto={texto.descripcion} etiqueta="la descripción" />
        </div>
        {/* Se muestra por bloques con poco aire entre ellos (la línea en blanco ocupaba demasiado); se copia igual. */}
        <div className="texto-publicar-valor texto-publicar-descripcion">
          {texto.descripcion.split("\n\n").map((bloque, i) => (
            <p key={i}>{bloque}</p>
          ))}
        </div>
      </div>
      <p className="panel-descarga-ayuda">Sale de los textos verificados del carrusel: no agrega nada que la fuente no diga.</p>
    </div>
  );
}
