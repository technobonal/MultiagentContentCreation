/**
 * PanelDescarga.tsx — P1 · Descargar el carrusel aprobado, listo para cada plataforma.
 *
 * Design thinking: la persona no elige «ZIP o PDF» (eso es técnico): elige DÓNDE lo va a publicar. Cada destino es
 * una FILA compacta (2026-12-08, como Canva o Buffer): logo de la red, nombre y formato, y «Descargar» a la derecha.
 * Antes era una tarjeta con un teléfono dibujado: ocupaba ~4 veces más y repetía lo que ya muestra el lienzo.
 *   · Instagram → un PNG de 1080×1350 (4:5) por slide, en un ZIP (Instagram sube imágenes sueltas).
 *   · LinkedIn  → un PDF de una página por slide, 4:5 (en LinkedIn un carrusel se sube como documento).
 * El backend comprueba antes de entregar que cumple lo que acepta cada una (2 a 20 slides, 1080×1350, RGB).
 * Aparece solo con el run aprobado (mismas reglas que `app/render/exportar.py`).
 * c5-8d-1: con «Reel» solo se descarga solo el Reel (las imágenes de las escenas no son algo que se publique) y el
 * texto para publicar es el de un video.
 * System design (SPEC §11): cada fila entera es un botón (blanco grande para el dedo, foco visible, `aria-busy` con
 * el indicador «trabajando»); una sola descarga a la vez. Sumar un destino es sumar una fila.
 */
import { AccesoFijo } from "./AccesoFijo.tsx";
import { useEffect, useState, type ReactNode } from "react";
import type { Estado } from "../timeline/types.ts";
import { esPoster, piezaVisible } from "./fase.ts";
import { FilaReel } from "./FilaReel.tsx";
import { IconoDocumento, IconoImagen, IconoImpresora, IconoInstagram, IconoLinkedin, IconoTiktok, IconoYoutube } from "./IconosPlataforma.tsx";
import { textoParaPublicar, type Red } from "./textoPublicar.ts";
import { verCuenta } from "../cuenta/cuentaApi.ts";
import { fijarMarca, firmaDe, marcaActual, useMarca } from "../cuenta/marcaPropia.ts";

const EXPORTABLES = new Set(["aprobada", "aprobada_con_advertencias", "aprobada_sin_visto_bueno"]);

export function esExportable(estadoFinal: string | undefined): boolean {
  return estadoFinal !== undefined && EXPORTABLES.has(estadoFinal);
}

export type Plataforma = Red;
type Formato = "zip" | "pdf" | "png" | "pdf_a4";
type Llamar = (url: string) => Promise<Response>;

interface Destino {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: string; // cómo lo llama la plataforma (o para qué sirve)
  readonly formato: Formato;
  readonly sufijo: string; // del nombre del archivo
  readonly detalle: string; // el formato exacto, para quien quiera saberlo
  readonly icono: ReactNode;
}

/** Redes del «Texto para publicar» (pestañas). */
export const REDES: readonly { readonly id: Plataforma; readonly nombre: string; readonly icono: ReactNode }[] = [
  { id: "instagram", nombre: "Instagram", icono: <IconoInstagram /> },
  { id: "linkedin", nombre: "LinkedIn", icono: <IconoLinkedin /> },
];

/** UF5 · Un Reel se sube a redes de video, no a LinkedIn como documento. */
export const REDES_REEL: typeof REDES = [
  { id: "instagram", nombre: "Instagram", icono: <IconoInstagram /> },
  { id: "tiktok", nombre: "TikTok", icono: <IconoTiktok /> },
  { id: "youtube", nombre: "Shorts", icono: <IconoYoutube /> },
];

export const DESTINOS: readonly Destino[] = [
  {
    id: "instagram",
    nombre: "Instagram",
    tipo: "Carrusel",
    formato: "zip",
    sufijo: "-instagram",
    detalle: "Carrusel · PNG\n1080×1350 px",
    icono: <IconoInstagram />,
  },
  {
    id: "linkedin",
    nombre: "LinkedIn",
    tipo: "Documento",
    formato: "pdf",
    sufijo: "-linkedin",
    detalle: "Documento · PDF\n1080×1350 px",
    icono: <IconoLinkedin />,
  },
];

/** PO1-c4: el póster es UNA imagen: sirve igual para Instagram, Facebook y LinkedIn; el PDF A4 es para imprimir. */
export const DESTINOS_POSTER: readonly Destino[] = [
  {
    id: "redes",
    nombre: "Para redes",
    tipo: "Imagen PNG",
    formato: "png",
    sufijo: "",
    detalle: "PNG · 1080×1350\nInstagram, Facebook, LinkedIn",
    icono: <IconoImagen />,
  },
  {
    id: "pdf",
    nombre: "PDF",
    tipo: "PDF 4:5",
    formato: "pdf",
    sufijo: "",
    detalle: "4:5 · 1080×1350\npara compartir",
    icono: <IconoDocumento />,
  },
  {
    id: "a4",
    nombre: "Imprimir A4",
    tipo: "PDF A4",
    formato: "pdf_a4",
    sufijo: "-a4",
    detalle: "PDF · alta resolución\nhoja A4 con margen",
    icono: <IconoImpresora />,
  },
];

/** Nombre del archivo: dice qué pieza es y para qué destino, así no se confunden en la carpeta de descargas. */
export function nombreArchivo(runId: string, destino: Destino, poster = false): string {
  const extension = destino.formato === "pdf_a4" ? "pdf" : destino.formato;
  return `${poster ? "poster" : "carrusel"}-${runId}${destino.sufijo}.${extension}`;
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

export function PanelDescarga({
  estado, runId, alHacerReel, reelPedido = false, reelArmado = false, reelALaVista,
}: { /** La descarga del Reel que se está mirando: va primera. */ reelALaVista?: ReactNode; estado: Estado; runId: string; /** Lleva a elegir y armar el Reel. */ alHacerReel?: () => void; /** Lo pidió en el formulario: le falta armarlo. */ reelPedido?: boolean; /** Ya lo armó: se vuelve a ver. */ reelArmado?: boolean }) {
  const [bajando, setBajando] = useState<string | null>(null);
  const [listo, setListo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!esExportable(estado.final?.estado_final)) return null;
  const poster = esPoster(estado);
  const reelSolo = piezaVisible(estado) === "reel";
  const destinos = reelSolo ? [] : poster ? DESTINOS_POSTER : DESTINOS;

  async function bajar(destino: Destino) {
    setError(null);
    setListo(null);
    setBajando(destino.id);
    const motivo = await descargar(runId, destino.formato, nombreArchivo(runId, destino, poster));
    setBajando(null);
    if (motivo) setError(motivo);
    else setListo(destino.id);
  }

  return (
    <section className="panel-descarga" aria-labelledby="titulo-descarga">
      <AccesoFijo destino=".panel-descarga" tono="listo" texto={reelSolo ? "Tu Reel está aprobado" : poster ? "Tu póster está listo" : "Tu carrusel está listo"} boton="Descargar" />
      <h2 id="titulo-descarga">Descargar para publicar</h2>
      <p className="panel-descarga-ayuda">
        {reelSolo
          ? "Descarga tu Reel y súbelo a Instagram, TikTok o YouTube Shorts."
          : poster
          ? "Elige qué vas a hacer con el póster: publicarlo, compartirlo o imprimirlo."
          : "Elige dónde lo vas a subir: el archivo sale con el formato que pide esa red."}
      </p>
      <div className="destinos">
        {reelALaVista}
        {destinos.map((d) => (
          <button
            key={d.id}
            type="button"
            className="destino"
            aria-busy={bajando === d.id}
            disabled={bajando !== null}
            onClick={() => void bajar(d)}
            aria-label={`Descargar para ${d.nombre} (${d.tipo})`}
            aria-describedby={`destino-${d.id}`}
          >
            <span className="destino-icono">{d.icono}</span>
            <span className="destino-texto">
              <span className="destino-nombre">{d.nombre}</span>
              <span className="destino-detalle" id={`destino-${d.id}`}>
                {d.detalle}
              </span>
            </span>
            <span className="destino-accion">
              {bajando === d.id ? "Preparando…" : listo === d.id ? "✓ Descargado" : "⬇ Descargar"}
            </span>
          </button>
        ))}
        {/* PO1-c5: el Reel pedido en el formulario (no aparece si no se pidió). */}
        {!reelALaVista && <FilaReel runId={runId} />}
        {alHacerReel && (
          <button type="button" className="destino destino-extra" onClick={alHacerReel}>
            <span className="destino-icono" aria-hidden="true">{reelArmado ? "▶" : "＋"}</span>
            <span className="destino-texto">
              <span className="destino-nombre">{reelArmado ? "Ver tu Reel" : reelPedido ? "Armar tu Reel" : `Hacer un Reel con ${poster ? "este póster" : "este carrusel"}`}</span>
              <span className="destino-detalle">{reelArmado ? "Está como lo dejaste: míralo o cámbialo" : reelPedido ? "Elige el diseño y mira al Director armarlo" : "Con los mismos textos, en segundos"}</span>
            </span>
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="panel-aprobacion-errores">
          {error}
        </p>
      )}
      <TextoParaPublicar estado={estado} pieza={reelSolo ? "del Reel" : poster ? "del póster" : "del carrusel"} />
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
      {hecho === "si" ? "✓ Copiado" : hecho === "no" ? "Selecciona y copia" : "📋 Copiar"}
    </button>
  );
}

/**
 * «Texto para publicar»: lo que va junto al carrusel en cada red, listo para copiar. Sale de los textos verificados
 * del carrusel (textoPublicar.ts): no agrega nada que la fuente no diga. Se muestra como texto (no un campo
 * editable): se corrige en el carrusel, y así la recarga por versión no lo toma por algo a medio escribir.
 */
function TextoParaPublicar({ estado, pieza }: { estado: Estado; pieza: string }) {
  const [red, setRed] = useState<Plataforma>("instagram");
  const marca = useMarca();
  useEffect(() => {
    // Se entró directo a la pieza, sin pasar por el formulario: la marca todavía no se leyó.
    if (marcaActual() === undefined) void verCuenta().then((r) => r.ok && fijarMarca(r.valor.editable ? r.valor.usuario.marca : null));
  }, []);
  const firma = firmaDe(marca, red, estado.run?.idioma_salida ?? "es");
  const texto = textoParaPublicar(estado, red, firma);
  return (
    <div className="texto-publicar">
      <div className="texto-publicar-cabeza">
        <h3>Texto para publicar</h3>
        <div className="segmentado" role="tablist" aria-label="Red">
          {(piezaVisible(estado) === "reel" ? REDES_REEL : REDES).map((d) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={red === d.id}
              className={red === d.id ? "segmentado-opcion activa" : "segmentado-opcion"}
              onClick={() => setRed(d.id)}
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
            <span className="texto-publicar-etiqueta">{red === "youtube" ? "Título del video" : "Título del documento"}</span>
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
      <p className="panel-descarga-ayuda">
        {estado.corregidos?.length
          ? `Sale de los textos ${pieza}, con tus correcciones.`
          : `Sale de los textos verificados ${pieza}: no agrega nada que la fuente no diga.`}
      </p>
    </div>
  );
}
