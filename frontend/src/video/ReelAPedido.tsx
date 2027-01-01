/**
 * ReelAPedido.tsx — RV3i · «＋ Hacer un Reel con este póster / carrusel» (pedido de Frank: antes aparecía un Reel
 * ya hecho, en un estilo que nadie había elegido).
 *
 * Tres momentos, uno por pantalla: elegir (DR1: el diseño en grande y los diez a la vista, con los textos de la pieza), ver al Director armarlo
 * escena por escena y, al estrenarse, descargarlo, cambiar el estilo o editarlo con él.
 * RV4 (2027-01-01, pedido de Frank en run_b87af99e): «Carrusel + Reel» y «Póster + Reel» usan este mismo camino, con lo
 * elegido en el formulario ya marcado (antes el Reel aparecía hecho). Si el Director no puede, se arma con los textos de
 * la pieza, sin él.
 * RV8: «Reel» solo usa esta misma pantalla; abre en «estrenado», con el Reel que la persona aprobó ya puesto.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { pedirFotos, type Foto } from "../generar/api.ts";
import { urlFoto } from "../generar/tiraFotos.ts";
import { FotosDelCarrusel } from "../generar/FotosDelCarrusel.tsx";
import type { HuecoImagen } from "../generar/tiraFotos.ts";
import { IconoReel } from "../lienzo/FilaReel.tsx";
import type { Estado } from "../timeline/types.ts";
import { AvisosReel } from "./AvisosReel.tsx";
import type { Despegue } from "./DirectorArmando.tsx";
import { DisenosReel } from "./DisenosReel.tsx";
import { conLetra, guionDesdeEstado } from "./guionDesdeEstado.ts";
import { enCurso, textoBoton } from "./mp4.ts";
import {
  conFotos, estilosQueCombinan, faltaDeFotos, fotosAlDia, fotosALaVista, fotosDeLaPieza, huecosDelReel, mismaEleccion, pedirOpcionesFotos, prepararFotos, resumenFotos, tiraDe,
  type EleccionFotos, type EtapaReel, type NombrePieza, type OpcionesFotos, type OrigenReel, type PedidoReel,
} from "./reelAPedido.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { textoVence } from "./vencimiento.ts";

const ReelEnVivo = lazy(() => import("./ReelEnVivo.tsx"));
const DirectorArmando = lazy(() => import("./DirectorArmando.tsx"));

interface Props {
  runId: string;
  estado: Estado; // con el pedido ya puesto (`conPedido`)
  video: EstudioVideo;
  nombre: NombrePieza;
  pedido: PedidoReel | null;
  etapa: EtapaReel;
  irA: (etapa: EtapaReel) => void;
  onArmar: (pedido: PedidoReel) => void;
  pausa: number; // ver `ReelEnVivo`
  musica: ReactNode; // la ficha «Música del Reel», debajo de las miniaturas (pedido de Frank)
  conRepeticion?: boolean; // «Ver cómo se armó» (RV2): con «Reel» solo, que puede abrirse sin haberlo visto armarse
}

export function ReelAPedido({ runId, estado, video, nombre, pedido, etapa, irA, onArmar, pausa, musica, conRepeticion = false }: Props) {
  const [repitiendo, setRepitiendo] = useState(false);
  const alEstrenar = useCallback((estrenado: boolean) => {
    if (estrenado) irA("estrenado");
  }, [irA]);
  // Elegir y armar empiezan arriba: el botón que trae hasta acá queda lejos (abajo de todo, o en la descarga).
  // Al volver de elegir, también: el Reel está arriba.
  const anterior = useRef(etapa);
  const conArriba = etapa === "elegir" || etapa === "armar" || anterior.current === "elegir";
  useEffect(() => {
    anterior.current = etapa;
    if (conArriba) document.querySelector(".reel-a-pedido")?.scrollIntoView({ block: "start" });
  }, [conArriba, etapa]);
  useEffect(() => {
    if (repitiendo) document.querySelector(".reel-a-pedido")?.scrollIntoView({ block: "start" });
  }, [repitiendo]);
  // DR1: de dónde despega la vista grande al empezar a armar (se mide antes de que la pantalla cambie).
  const despegue = useRef<Despegue | null>(null);
  const armar = (nuevo: PedidoReel) => {
    const vista = document.querySelector(".disenos-reel-vista");
    const guion = guionDesdeEstado(estado, nuevo.estilo);
    despegue.current = vista && { caja: vista.getBoundingClientRect(), guion: guion && conLetra(conFotos(guion, nuevo.fotos), estado) };
    onArmar(nuevo);
  };
  const trabajando = video.director.fase === "trabajando";
  if (etapa === "elegir") {
    // Con un Reel ya armado, se puede volver a él sin cambiar nada (pedido de Frank en run_41653ab0).
    const hayReel = pedido !== null && video.guion !== null && video.problemas.length === 0 && !trabajando;
    return (
      <ElegirReel runId={runId} estado={estado} nombre={nombre} inicial={pedido} onArmar={armar} onVolver={hayReel ? () => irA("estrenado") : undefined} />
    );
  }

  if (etapa === "armar" && trabajando) {
    return (
      <div className="reel-a-pedido">
        <Suspense fallback={<p className="panel-video-ayuda">Preparando tu Reel…</p>}>
          <DirectorArmando estado={estado} video={video} despegue={despegue.current} />
        </Suspense>
      </div>
    );
  }

  const problema = video.guion ? video.problemas[0] : "todavía no hay textos.";
  if (!video.guion || problema !== undefined) {
    return (
      <div className="reel-a-pedido">
        <p role="alert" className="panel-aprobacion-errores">No se pudo armar el Reel: {problema}</p>
        <button type="button" className="boton boton--secundaria" onClick={() => irA("elegir")}>Elegir otro estilo</button>
      </div>
    );
  }
  if (repitiendo) {
    return (
      <div className="reel-a-pedido">
        <Suspense fallback={<p className="panel-video-ayuda">Preparando la repetición…</p>}>
          <ReelEnVivo estado={estado} guion={video.guion} />
        </Suspense>
        <div className="escenario-reel-acciones acciones-reel">
          <button type="button" className="accion-reel" onClick={() => setRepitiendo(false)}>
            <span aria-hidden="true">←</span> Volver a mi Reel
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="reel-a-pedido">
      <Suspense fallback={<p className="panel-video-ayuda">Preparando tu Reel…</p>}>
        <ReelEnVivo estado={estado} guion={video.guion} estrenado={etapa === "estrenado" || video.delDirector} onEstreno={alEstrenar} pausa={pausa} />
      </Suspense>
      {etapa === "estrenado" && (
        <div className="retoques musica-del-reel">{musica}</div>
      )}
      {etapa === "estrenado" && (
        <div className="escenario-reel-acciones acciones-reel">
          <button type="button" className="accion-reel" onClick={() => irA("elegir")}>
            <span aria-hidden="true">❖</span> Elegir otro estilo
          </button>
          {conRepeticion && (
            <button type="button" className="accion-reel" onClick={() => setRepitiendo(true)}>
              <span aria-hidden="true">▶</span> Ver cómo se armó
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** La descarga del Reel armado: la primera fila de «Descargar para publicar», con las demás (pedido de Frank, 2027-01-01). */
export function DescargaDelReel({ video, espera }: {
  video: Pick<EstudioVideo, "mp4" | "descargarMp4">;
  espera?: string; // por qué todavía no se puede bajar (con «Reel» solo, la fila está siempre)
}) {
  const { mp4 } = video;
  const haciendo = enCurso(mp4);
  return (
    <>
      <button type="button" className="destino destino--reel" aria-busy={haciendo} disabled={haciendo || espera !== undefined} onClick={video.descargarMp4} aria-label="Descargar el Reel (MP4)" aria-describedby="destino-reel">
        <span className="destino-icono"><IconoReel /></span>
        <span className="destino-texto">
          <span className="destino-nombre">Reel</span>
          <span className="destino-detalle" id="destino-reel">{haciendo ? textoBoton(mp4) : espera ?? "Video · MP4\n1080×1920 px"}</span>
          {haciendo && (
            <span className="destino-progreso" aria-hidden="true"><span style={{ width: `${mp4.fase === "progreso" ? mp4.pct : 0}%` }} /></span>
          )}
        </span>
        <span className={haciendo ? "destino-accion destino-accion--espera" : "destino-accion"}>
          {haciendo ? "Preparando…" : mp4.fase === "listo" ? "✓ Descargado" : "⬇ Descargar"}
        </span>
      </button>
      {mp4.fase === "listo" && (
        <div className="destino-nota">
          <p className="panel-video-ayuda" role="status">
            {`Listo: tu video ya se descargó. ${textoVence(mp4.vence)}`.trim()}
          </p>
          <AvisosReel avisos={mp4.avisos} comoArreglarlo="Prueba con otro estilo o corrige el texto." />
        </div>
      )}
      {mp4.fase === "error" && <p role="alert" className="panel-aprobacion-errores destino-nota">{mp4.motivos[0]}</p>}
    </>
  );
}

type Borrador = PedidoReel & { eleccion: EleccionFotos };

export function ElegirReel({ runId, estado, nombre, inicial, onArmar, onVolver }: {
  runId: string; estado: Estado; nombre: NombrePieza; inicial: PedidoReel | null; onArmar: (pedido: PedidoReel) => void;
  onVolver?: () => void; // solo si ya hay un Reel armado
}) {
  const deLaPieza = useMemo(() => fotosDeLaPieza(estado), [estado]);
  const huecos = useMemo(() => huecosDelReel(estado), [estado]);
  const combinan = useMemo(() => estilosQueCombinan(estado.plantilla?.plantilla_id), [estado.plantilla?.plantilla_id]);
  const [borrador, setBorrador] = useState<Borrador>(() => ({
    // El del formulario; si no pidió Reel, el que mejor combina con su pieza (se ve en grande y se cambia con un toque).
    estilo: estado.run?.reel_estilo ?? combinan[0] ?? "tipografia_cinetica",
    pista: estado.run?.reel_pista ?? null,
    // Sin un pedido anterior (se recargó la página), la letra es la que quedó guardada con la pieza.
    ...(inicial ?? { efecto: estado.run?.reel_efecto, efectoEn: estado.run?.reel_efecto_en && [...estado.run.reel_efecto_en] }),
    eleccion: inicial?.eleccion ?? { origen: deLaPieza.length > 0 ? "pieza" : "ninguna", porSlide: {}, sobrePdf: {}, licencia: "" },
  }));
  const [preparando, setPreparando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { eleccion } = borrador;
  const cambiarFotos = useCallback((e: Partial<EleccionFotos>) => {
    setError(null);
    setBorrador((b) => ({ ...b, eleccion: { ...b.eleccion, ...e } }));
  }, []);

  async function armar() {
    if (preparando) return;
    const { fotos: _anteriores, ...pedido } = borrador;
    if (eleccion.origen === "pieza") return onArmar(pedido);
    if (eleccion.origen === "ninguna") return onArmar({ ...pedido, fotos: {} });
    // Solo cambió el estilo, la letra o la música: las fotos ya están listas (las de un PDF grande tardan).
    if (inicial?.fotos && mismaEleccion(inicial.eleccion, eleccion) && fotosAlDia(inicial.fotos, eleccion)) return onArmar({ ...pedido, fotos: inicial.fotos });
    setError(null);
    setPreparando(true);
    const r = await prepararFotos(runId, eleccion, huecos.length);
    setPreparando(false);
    if (r.ok) onArmar({ ...pedido, fotos: r.datos });
    else setError(r.error);
  }

  const falta = faltaDeFotos(eleccion);
  const aLaVista = useMemo(() => fotosALaVista(eleccion, inicial, (archivo) => urlFoto(archivo, 320)), [eleccion, inicial]);
  return (
    <section className="reel-a-pedido elegir-reel" aria-label="Elegir cómo será tu Reel">
      <h2 className="disenos-reel-titulo">¿Cómo quieres tu Reel?</h2>
      <DisenosReel
        estado={estado}
        nombre={nombre}
        combinan={combinan}
        elegido={borrador.estilo}
        fotos={aLaVista}
        onElegir={(estilo) => setBorrador((b) => ({ ...b, estilo }))}
      >
        <FotosDelReel runId={runId} nombre={nombre} deLaPieza={deLaPieza} huecos={huecos} eleccion={eleccion} onCambiar={cambiarFotos} ocupado={preparando} falta={falta !== null} />
        {preparando && eleccion.origen === "pdf" && (
          <p role="status" className="panel-video-ayuda">Buscamos las mejores fotos de tu PDF. Si tiene muchas páginas, puede tardar más de un minuto.</p>
        )}
        {error && <p role="alert" className="panel-aprobacion-errores">{error}</p>}
        <div className="reel-a-pedido-barra">
          {onVolver && (
            <button type="button" className="boton boton--secundaria" disabled={preparando} onClick={onVolver}>
              ← Volver a mi Reel
            </button>
          )}
          <button type="button" className="boton-play" disabled={falta !== null || preparando} aria-busy={preparando} onClick={() => void armar()}>
            <span aria-hidden="true">▶</span> {preparando ? "Preparando tus fotos…" : (falta ?? (onVolver ? "Armar otro Reel" : "Armar mi Reel"))}
          </button>
        </div>
        <p className="disenos-reel-nota">Las letras y la música las cambias después, mirándolo.</p>
      </DisenosReel>
    </section>
  );
}

/** RV3k · Las tarjetas del formulario más la de la pieza, que muestra su foto de verdad. Con «Del PDF» y «Mis fotos»
 * aparece la misma tira de siempre: se toca una escena y después la foto. Cambiar de tarjeta no borra lo elegido.
 * DR2: cerrado es una línea que dice qué fotos lleva; «Cambiar» abre las opciones. Si falta algo, queda abierto. */
function FotosDelReel({ runId, nombre, deLaPieza, huecos, eleccion, onCambiar, ocupado, falta }: {
  runId: string; nombre: NombrePieza; deLaPieza: readonly { ref: string; src: string }[]; huecos: HuecoImagen[];
  eleccion: EleccionFotos; onCambiar: (e: Partial<EleccionFotos>) => void; ocupado: boolean; falta: boolean;
}) {
  const { origen, licencia } = eleccion;
  const [cambiando, setCambiando] = useState(false);
  const abierto = cambiando || falta;
  const [opciones, setOpciones] = useState<OpcionesFotos | null>(null);
  const [biblioteca, setBiblioteca] = useState<Foto[]>([]);
  const licenciaVacia = useRef(licencia === "");
  useEffect(() => {
    let vigente = true;
    void pedirOpcionesFotos(runId).then((r) => {
      if (!vigente || !r.ok) return;
      setOpciones(r.datos);
      if (licenciaVacia.current && r.datos.licencia) onCambiar({ licencia: r.datos.licencia });
    });
    void pedirFotos().then((r) => vigente && r.ok && setBiblioteca(r.datos));
    return () => {
      vigente = false;
    };
  }, [runId, onCambiar]);

  const n = deLaPieza.length;
  const hayPdf = opciones?.pdf === true;
  const primera = origen === "mias" ? Object.values(eleccion.porSlide)[0] : undefined;
  const muestra = origen === "pieza" ? deLaPieza[0]?.src : primera && urlFoto(primera, 160);
  const tarjetas: { id: OrigenReel; icono: ReactNode; titulo: string; desc: string; apagada?: boolean }[] = [
    {
      id: "pieza",
      icono: n > 0 ? <img className="foto-de-la-pieza" src={deLaPieza[0]!.src} alt="" /> : <span className="pieza-simbolo">🖼</span>,
      titulo: n > 1 ? `Las del ${nombre}` : `La del ${nombre}`,
      desc: n === 0 ? `Tu ${nombre} no tiene fotos` : n > 1 ? `${n} fotos` : "La misma foto",
      apagada: n === 0,
    },
    { id: "pdf", icono: <span className="pieza-simbolo">📄</span>, titulo: "Del PDF", desc: opciones && !hayPdf ? "No hay un PDF guardado" : "Las elegimos por ti", apagada: !hayPdf },
    { id: "mias", icono: <span className="pieza-simbolo">📷</span>, titulo: "Mis fotos", desc: "Tú las subes y las ubicas" },
    { id: "ninguna", icono: <span className="pieza-simbolo">Aa</span>, titulo: "Sin fotos", desc: "Solo texto y diseño" },
  ];
  return (
    <div className="fotos-reel">
      <button type="button" className="fotos-reel-linea" aria-expanded={abierto} disabled={ocupado || falta} onClick={() => setCambiando(!abierto)}>
        <span className="fotos-reel-muestra" aria-hidden="true">{muestra ? <img src={muestra} alt="" /> : origen === "pdf" ? "📄" : "Aa"}</span>
        <span className="fotos-reel-texto">
          <strong>Fotos</strong>
          <span>{resumenFotos(eleccion, nombre, n)}</span>
        </span>
        <span className="fotos-reel-accion">{falta ? "" : abierto ? "Listo" : "Cambiar ›"}</span>
      </button>
      {abierto && <>
      <div className="origen-fotos origen-fotos--reel" role="radiogroup" aria-label="Fotos del Reel">
        {tarjetas.map(({ id, icono, titulo, desc, apagada = false }) => (
          <label key={id} className={["pieza", origen === id ? "pieza-elegida" : "", apagada ? "origen-apagado" : ""].join(" ")}>
            <input type="radio" name="fotos-reel" checked={origen === id} disabled={apagada || ocupado} onChange={() => onCambiar({ origen: id })} />
            <span className="pieza-icono" aria-hidden="true">{icono}</span>
            <span className="pieza-nombre">{titulo}</span>
            <span className="pieza-desc">{desc}</span>
          </label>
        ))}
      </div>
      {origen === "pdf" && (
        <div className="origen-permiso">
          <p>Al elegir esta opción confirmas que tienes permiso para usar las fotos del PDF. Si prefieres una tuya en alguna escena, tócala y elige la foto.</p>
          <label className="permiso-licencia">
            <span>Licencia de las fotos</span>
            <input value={licencia} disabled={ocupado} onChange={(e) => onCambiar({ licencia: e.currentTarget.value })} />
          </label>
        </div>
      )}
      {(origen === "pdf" || origen === "mias") && (
        <FotosDelCarrusel
          huecos={huecos}
          porSlide={tiraDe(eleccion)}
          onPorSlide={(tira) => onCambiar(origen === "pdf" ? { sobrePdf: tira } : { porSlide: tira })}
          fotos={biblioteca}
          setFotos={setBiblioteca}
          delPdf={origen === "pdf"}
          ocupado={ocupado}
        />
      )}
      </>}
    </div>
  );
}
