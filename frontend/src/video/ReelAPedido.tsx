/**
 * ReelAPedido.tsx — RV3i · «＋ Hacer un Reel con este póster / carrusel» (pedido de Frank: antes aparecía un Reel
 * ya hecho, en un estilo que nadie había elegido).
 *
 * Tres momentos, uno por pantalla: elegir (DR1: el diseño en grande y los diez a la vista, con los textos de la pieza), ver al Director armarlo
 * escena por escena y, al estrenarse, descargarlo, cambiar el estilo o editarlo con él.
 * RV4 (2027-01-01, pedido de Frank en run_b87af99e): «Carrusel + Reel» y «Póster + Reel» usan este mismo camino, con lo
 * elegido en el formulario ya marcado (antes el Reel aparecía hecho). Si el Director no puede, se arma con los textos de
 * la pieza, sin él.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { pedirFotos, type Foto } from "../generar/api.ts";
import { urlFoto } from "../generar/tiraFotos.ts";
import { FotosDelCarrusel } from "../generar/FotosDelCarrusel.tsx";
import type { HuecoImagen } from "../generar/tiraFotos.ts";
import type { Estado } from "../timeline/types.ts";
import { AvisosReel } from "./AvisosReel.tsx";
import type { Despegue } from "./DirectorArmando.tsx";
import { DisenosReel } from "./DisenosReel.tsx";
import { conLetra, guionDesdeEstado } from "./guionDesdeEstado.ts";
import { enCurso, textoBoton } from "./mp4.ts";
import { EscenarioVideo } from "./PanelVideo.tsx";
import {
  conFotos, estilosQueCombinan, faltaDeFotos, fotosALaVista, fotosDeLaPieza, huecosDelReel, mismaEleccion, pedirOpcionesFotos, prepararFotos, tiraDe,
  type EleccionFotos, type EtapaReel, type OpcionesFotos, type OrigenReel, type PedidoReel,
} from "./reelAPedido.ts";
import type { EstudioVideo } from "./useEstudioVideo.ts";
import { textoVence } from "./vencimiento.ts";

const ReelEnVivo = lazy(() => import("./ReelEnVivo.tsx"));
const DirectorArmando = lazy(() => import("./DirectorArmando.tsx"));

interface Props {
  runId: string;
  estado: Estado; // con el pedido ya puesto (`conPedido`)
  video: EstudioVideo;
  poster: boolean;
  pedido: PedidoReel | null;
  etapa: EtapaReel;
  irA: (etapa: EtapaReel) => void;
  onArmar: (pedido: PedidoReel) => void;
  pausa: number; // ver `ReelEnVivo`
}

export function ReelAPedido({ runId, estado, video, poster, pedido, etapa, irA, onArmar, pausa }: Props) {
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
      <ElegirReel runId={runId} estado={estado} poster={poster} inicial={pedido} onArmar={armar} onVolver={hayReel ? () => irA("estrenado") : undefined} />
    );
  }
  if (etapa === "estudio") {
    return (
      <>
        <button type="button" className="boton boton--secundaria boton--chico escenario-reel-volver" disabled={trabajando} onClick={() => irA("estrenado")}>
          ← Volver a mi Reel
        </button>
        <EscenarioVideo video={video} />
      </>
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
  return (
    <div className="reel-a-pedido">
      <Suspense fallback={<p className="panel-video-ayuda">Preparando tu Reel…</p>}>
        <ReelEnVivo estado={estado} guion={video.guion} estrenado={etapa === "estrenado" || video.delDirector} onEstreno={alEstrenar} pausa={pausa} />
      </Suspense>
      {etapa === "estrenado" && (
        <>
          <div className="escenario-reel-acciones">
            <button type="button" className="boton boton--decision boton--grande" onClick={video.descargarMp4} disabled={enCurso(video.mp4)}>
              <span aria-hidden="true">⬇</span> {textoBoton(video.mp4)}
            </button>
            <button type="button" className="boton boton--secundaria" onClick={() => irA("elegir")}>
              Elegir otro estilo
            </button>
            <button type="button" className="boton boton--secundaria" onClick={() => irA("estudio")}>
              ✎ Editarlo con el Director
            </button>
          </div>
          {enCurso(video.mp4) && (
            <progress className="progreso-mp4" max={100} value={video.mp4.fase === "progreso" ? video.mp4.pct : undefined} aria-label="Avance del video" />
          )}
          {video.mp4.fase === "listo" && (
            <>
              <p className="panel-video-ayuda" role="status">
                {`Listo: tu video ya se descargó. ${textoVence(video.mp4.vence)}`.trim()}
              </p>
              <AvisosReel avisos={video.mp4.avisos} comoArreglarlo="Prueba con otro estilo o edítalo con el Director." />
            </>
          )}
          {video.mp4.fase === "error" && <p role="alert" className="panel-aprobacion-errores">{video.mp4.motivos[0]}</p>}
        </>
      )}
    </div>
  );
}

type Borrador = PedidoReel & { eleccion: EleccionFotos };

export function ElegirReel({ runId, estado, poster, inicial, onArmar, onVolver }: {
  runId: string; estado: Estado; poster: boolean; inicial: PedidoReel | null; onArmar: (pedido: PedidoReel) => void;
  onVolver?: () => void; // solo si ya hay un Reel armado
}) {
  const nombre = poster ? "póster" : "carrusel";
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
    if (inicial?.fotos && mismaEleccion(inicial.eleccion, eleccion)) return onArmar({ ...pedido, fotos: inicial.fotos });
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
      />
      <FotosDelReel runId={runId} nombre={nombre} deLaPieza={deLaPieza} huecos={huecos} eleccion={eleccion} onCambiar={cambiarFotos} ocupado={preparando} />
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
    </section>
  );
}

/** RV3k · Las tarjetas del formulario más la de la pieza, que muestra su foto de verdad. Con «Del PDF» y «Mis fotos»
 * aparece la misma tira de siempre: se toca una escena y después la foto. Cambiar de tarjeta no borra lo elegido. */
function FotosDelReel({ runId, nombre, deLaPieza, huecos, eleccion, onCambiar, ocupado }: {
  runId: string; nombre: "póster" | "carrusel"; deLaPieza: readonly { ref: string; src: string }[]; huecos: HuecoImagen[];
  eleccion: EleccionFotos; onCambiar: (e: Partial<EleccionFotos>) => void; ocupado: boolean;
}) {
  const { origen, licencia } = eleccion;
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
    <>
      <p className="paso-titulo">Fotos</p>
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
    </>
  );
}
