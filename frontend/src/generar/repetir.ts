/**
 * repetir.ts — UF3 · «Hacer otra igual»: del pedido guardado de una pieza al formulario ya completado. Nunca genera sola.
 * `pedidoDeEntrada` es la vuelta de `armarEntrada`: lo que sale de acá, mandado de nuevo, es el mismo pedido.
 */
import { esPdf, pedir, pedirFuentes, VIDEO_POR_DEFECTO, type Pedido, type Respuesta } from "./api.ts";
import { guardarBorrador } from "./borrador.ts";
import { nombreFuente } from "./misCarruseles.ts";
import { recordarPermiso } from "./permisoFotos.ts";

/** Lo que se usa de una entrada del contrato. Las viejas pueden no traer todo. */
interface Entrada {
  fuente?: { referencia?: string; idioma_salida?: Pedido["idioma"]; atribucion?: string; licencia?: string; licencia_fotos?: string };
  destino?: { formato?: string; objetivo?: string; publicacion?: Pedido["publicacion"] };
  diseno?: {
    plantilla?: { valor?: string }; variante?: string; composicion?: string; moldes?: Pedido["moldes"];
    tamano_letra?: Pedido["tamanoLetra"]; efecto?: Pedido["efecto"]; mascota?: boolean;
  };
  recursos?: { enlace?: string; imagenes?: { archivo?: string; slide?: number }[] };
  video?: {
    estilo?: NonNullable<Pedido["video"]>["estilo"]; musica?: { pista?: string }; principal?: boolean;
    efecto?: NonNullable<Pedido["video"]>["efecto"]; efecto_en?: NonNullable<Pedido["video"]>["efectoEn"];
  };
}

export function pedidoDeEntrada({ fuente = {}, destino = {}, diseno = {}, recursos = {}, video }: Entrada): Pedido {
  const nombre = fuente.referencia ?? "";
  const plantilla = diseno.plantilla?.valor ?? "auto";
  const poster = destino.formato?.startsWith("poster") ?? false;
  const delPdf = fuente.licencia_fotos !== undefined;
  const fotos = Object.fromEntries((recursos.imagenes ?? []).flatMap((i) => (i.archivo && i.slide ? [[i.slide, i.archivo]] : [])));
  const conFotos = Object.keys(fotos).length > 0;
  return {
    fuente: nombre,
    plantilla: poster ? "auto" : plantilla,
    variante: diseno.variante ?? "auto",
    composicion: diseno.composicion ?? "auto",
    publicacion: destino.publicacion,
    moldes: diseno.moldes,
    tamanoLetra: diseno.tamano_letra,
    efecto: diseno.efecto,
    mascota: diseno.mascota,
    idioma: fuente.idioma_salida ?? "es",
    atribucion: fuente.atribucion ?? "",
    licencia: fuente.licencia ?? "Uso interno",
    fotos: !esPdf(nombre) ? "pendiente" : delPdf ? "si" : "no",
    licenciaFotos: fuente.licencia_fotos ?? "Fotos propias del autor",
    origenFotos: delPdf ? "pdf" : conFotos ? "mias" : "ninguna",
    ...(conFotos ? (delPdf ? { fotosSobrePdf: { fuente: nombre, porSlide: fotos } } : { fotosPorSlide: fotos }) : {}),
    pieza: poster ? "poster" : "carrusel",
    ...(poster ? { poster: { plantilla, formato: destino.formato ?? "", objetivo: destino.objetivo ?? "" } } : {}),
    enlace: recursos.enlace,
    ...(video ? {
      video: {
        estilo: video.estilo ?? VIDEO_POR_DEFECTO.estilo, pista: video.musica?.pista ?? null,
        ...(video.efecto ? { efecto: video.efecto } : {}), ...(video.efecto_en ? { efectoEn: video.efecto_en } : {}),
      },
      reelPrincipal: video.principal === true,
    } : {}),
  };
}

/** Deja el formulario como se pidió `runId`; quien llama lo abre. Falla con un motivo si su documento ya no está. */
export async function prepararOtraIgual(runId: string, llamar: typeof fetch = fetch): Promise<Respuesta<null>> {
  const [r, fuentes] = await Promise.all([
    pedir<Entrada>(`/api/runs/${encodeURIComponent(runId)}/pedido`, undefined, llamar), pedirFuentes(llamar),
  ]);
  if (!r.ok) return r;
  if (!fuentes.ok) return fuentes;
  const pedido = pedidoDeEntrada(r.datos);
  if (!fuentes.datos.some((f) => f.nombre === pedido.fuente))
    return { ok: false, error: `El documento «${nombreFuente(pedido.fuente)}» ya no está. Súbelo de nuevo para hacer otra.` };
  if (pedido.fotos !== "pendiente") recordarPermiso(pedido.fuente, pedido.fotos);
  guardarBorrador(pedido);
  return { ok: true, datos: null };
}

/** Cancela la pieza si se está generando y la borra. No se puede deshacer. */
export const borrarPieza = (runId: string, llamar: typeof fetch = fetch): Promise<Respuesta<unknown>> =>
  pedir(`/api/runs/${encodeURIComponent(runId)}`, { method: "DELETE" }, llamar);
