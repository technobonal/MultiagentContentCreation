/**
 * App.tsx — Pantalla principal: elige la fuente de eventos (grabación local o servidor SSE),
 * carga la plantilla y muestra la mesa de agentes, el lienzo, las miniaturas y los controles.
 * Lienzo no cambia entre fuentes: ambas cumplen la interfaz Reproductor.
 * En modo Servidor los botones 1x/2x/3x repiten el run guardado animado (el backend espacia los eventos
 * con ?ritmo=N); un run en curso sigue a su ritmo real.
 * CAMBIO: el slide que se mira puede elegirse a mano (miniatura sin eventos, como el de
 * fuentes y sello); la elección se suelta sola cuando llega un evento nuevo o se salta en el tiempo.
 * 9B-3: en modo Servidor, si la conexión termina en error se avisa al lienzo (`runFallido`)
 * para que el avatar vuelva a reposo con la burbuja de fallo.
 */
import { AvisoVencimientos } from "./video/AvisoVencimientos.tsx";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { NuevoCarrusel } from "./generar/NuevoCarrusel.tsx";
import { AbriendoPieza } from "./generar/AbriendoPieza.tsx";
import { portadaVista } from "./generar/portada.ts";
import { useRotulo } from "./generar/useRotulo.ts";
import { MisCarruseles } from "./generar/MisCarruseles.tsx";
import { AccionesPieza, type Momento } from "./generar/AccionesPieza.tsx";
import { irAlPaso } from "./generar/irAlPaso.ts";
import { avisarEnPestana } from "./lib/avisoEnPestana.ts";
import { createPortal } from "react-dom";
import type { Propuesta } from "./generar/ideas.ts";
import { HASH_EJEMPLO, hashDeRun, runDeHash, runExiste } from "./generar/navegacion.ts";
import { PanelAprendizaje } from "./aprendizaje/PanelAprendizaje.tsx";
import { Marca } from "./cuenta/Marca.tsx";
import type { SesionApp } from "./cuenta/Puerta.tsx";
import { Almacenamiento } from "./admin/Almacenamiento.tsx";
import { Usuarios } from "./admin/Usuarios.tsx";
import { MenuCuenta } from "./cuenta/MenuCuenta.tsx";
import { MiCuenta, type Seccion } from "./cuenta/MiCuenta.tsx";
import { ABRIR_MARCA } from "./cuenta/marcaPropia.ts";
import { cargarGrabacion, listarGrabaciones } from "./lib/grabacion.ts";
import { esPoster, idiomaDeGuia, leerEleccion } from "./lienzo/fase.ts";
import type { EleccionIdioma, IdiomaFase } from "./lienzo/fase.ts";
import { Lienzo } from "./lienzo/Lienzo.tsx";
import { conAjustes, estadoConAjustes, estadoConTextos, useAjustesRun } from "./lienzo/ajustesRun.ts";
import { CorregirTexto } from "./lienzo/CorregirTexto.tsx";
import { RetocarDiseno } from "./lienzo/RetocarDiseno.tsx";
import { KiraDice } from "./lienzo/KiraDice.tsx";
import { MesaAgentes } from "./lienzo/MesaAgentes.tsx";
import { AvisoEspera, useSilencioLargo } from "./lienzo/AvisoEspera.tsx";
import { AvisoFila } from "./lienzo/AvisoFila.tsx";
import { agenteEnSilencio } from "./lienzo/espera.ts";
import { PanelAprobacion } from "./lienzo/PanelAprobacion.tsx";
// NUEVO: reglas del slide elegido a mano.
import { aplicarSlideManual } from "./lienzo/slideManual.ts";
import { RevisionSlide } from "./lienzo/RevisionSlide.tsx";
import { TiraMiniaturas } from "./lienzo/TiraMiniaturas.tsx";
// NUEVO: estado de la conexión SSE.
import { useEnVivo } from "./lienzo/useEnVivo.ts";
import { ControlDibujo } from "./lienzo/ControlDibujo.tsx";
import { eleccionDelRun, usePlantilla } from "./lienzo/usePlantilla.ts";
import { useReproductor } from "./lienzo/useReproductor.ts";
// NUEVO: fuente de eventos por SSE (misma interfaz que Reproductor).
import { crearFuenteEnVivo } from "./timeline/fuenteEnVivo.ts";
import { AvisoVersion } from "./lienzo/AvisoVersion.tsx";
import { ReporteImpresion } from "./lienzo/ReporteImpresion.tsx";
import { Estreno, mereceEstreno } from "./lienzo/Estreno.tsx";
import { PanelDescarga } from "./lienzo/PanelDescarga.tsx";
import { EquipoVideo, SelectorPieza, videoDisponible, type Pieza } from "./video/PanelVideo.tsx";
import { useEstudioVideo } from "./video/useEstudioVideo.ts";
import { DescargaDelReel, ReelAPedido } from "./video/ReelAPedido.tsx";
import { camposDelReel } from "./video/textosDelReel.ts";
import { reelDeFabrica, reelGuardado, useReelGuardado } from "./video/useReelGuardado.ts";
import { LetrasDelReel } from "./generar/PasoVideo.tsx";
import { GRABACION_EJEMPLO, TarjetaEjemplo } from "./generar/Ejemplo.tsx";
import { conLetraReel, conPedido, fotosAlDia, huecosDelReel, letraGuardada, paraGuardar, prepararFotos, type EtapaReel, type LetraReel, type NombrePieza, type PedidoReel } from "./video/reelAPedido.ts";

import { revisarVersion } from "./lib/version.ts";
import type { EstadoConexion, FuenteEnVivo } from "./timeline/fuenteEnVivo.ts";
// Las velocidades salen del reproductor (única fuente de verdad); no hay lista local.
import { VELOCIDADES, crearReproductor } from "./timeline/reproductor.ts";
import type { Reproductor, VistaReproductor } from "./timeline/reproductor.ts";
// PO1-c5 (c5-6a): el Reel en vivo carga Remotion: solo lo baja quien pidió un Reel.
const ReelEnVivo = lazy(() => import("./video/ReelEnVivo.tsx"));
const MusicaDelReel = lazy(() => import("./video/MusicaDelReel.tsx"));

// De dónde vienen los eventos.
type ModoFuente = "grabacion" | "servidor";

// Run que se propone por defecto en modo Servidor (la grabación b5 servida por el backend).
// T3: desde este ancho la pantalla es «estudio» (tres columnas, lienzo con el alto justo); debajo, se apila.
const ANCHO_ESTUDIO = 1100;
const ALTO_LIENZO_MIN = 300;
// Lo que ocupan las columnas laterales (revisión 340 + equipo 220), los dos huecos (2 × 28) y los márgenes; igual que en style.css.
const RESERVA_LATERALES = 660;
// Con los retoques a la vista: revisión 320 + equipo 280 (para poder escribir), huecos 2 × 16, bordes 2 × 12 y la barra
// de scroll. Las columnas van pegadas a los bordes para que el carrusel sea lo más ancho posible.
const RESERVA_CON_RETOQUES = 672;

// Texto que se muestra para cada estado de la conexión.
const ETIQUETA_CONEXION: Record<EstadoConexion, string> = {
  conectando: "Abriendo tu pieza…",
  abierta: "Conectada",
  reconectando: "Reconectando…",
  cerrada: "Finalizada",
  error: "Error",
};

// Convierte cualquier error en un texto legible.
function mensaje(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

// Mesa de agentes, lienzo, miniaturas y controles de un reproductor ya creado.
function Pantalla({
  reproductor,
  idiomaGuia,
  runFallido = false,
  runId,
  slideManual: slideControlado,
  onVerSlide: onVerControlado,
  arriba,
  lateral,
  selector,
  escenario,
  equipo,
  retoques,
  ajusteReel,
  estreno = false,
  onCerrarEstreno,
}: {
  reproductor: Reproductor;
  idiomaGuia: IdiomaFase;
  // NUEVO (9B-3): el canal falló (solo modo Servidor; false por defecto).
  runFallido?: boolean;
  // Solo en modo Servidor: habilita re-verificar un slide desde la revisión (A5).
  runId?: string;
  // UX Paso 2: en modo Servidor el slide en revisión lo controla la pantalla de arriba (para que la
  // barra de decisión pueda saltar a un slide). Sin estas props, la tira maneja su propio estado.
  slideManual?: number | null;
  onVerSlide?: (slide: number | null) => void;
  // T2: lo que va arriba (estado de la conexión, aviso de espera) y al final (aprobación) de la columna derecha.
  arriba?: ReactNode;
  lateral?: ReactNode;
  // LZ1 · escenario único: el selector de pieza va arriba del centro; si hay `escenario`, reemplaza al lienzo
  // (con sus miniaturas y controles) y `equipo` reemplaza a la mesa de agentes. Sin ellos, todo queda como antes.
  selector?: ReactNode;
  escenario?: ReactNode;
  equipo?: ReactNode;
  // Los retoques de la pieza aprobada (letras, paleta y textos). Viven arriba: la descarga y el Reel también los usan.
  retoques?: ReturnType<typeof useAjustesRun>;
  // Las letras del Reel: mismo lugar que las del carrusel (pedido de Frank: aparecían del otro lado).
  ajusteReel?: ReactNode;
  // E2: la persona acaba de aprobar esta pieza.
  estreno?: boolean;
  onCerrarEstreno?: () => void;
}) {
  const vista = useReproductor(reproductor);
  // Silencio largo en vivo tras el director de arte: el que trabaja es el revisor (suele esperar cupo de Groq).
  const silencioLargo = useSilencioLargo(vista.estado, runId !== undefined);
  const relevo = silencioLargo ? agenteEnSilencio(vista.estado) : null;
  // La plantilla la decide el run (evento plantilla_elegida); mientras no llega, la de por defecto.
  // Con el carrusel aprobado, la persona puede cambiar el efecto de las letras (ajustes del run, aparte de los eventos).
  const aprobado = vista.estado.final?.estado_final.startsWith("aprobada") ?? false;
  const ajustes = retoques?.ajustes ?? null;
  const { svg, error: errorSvg } = usePlantilla(
    vista.estado.plantilla?.plantilla_id,
    conAjustes(eleccionDelRun(vista.estado.plantilla), ajustes),
  );

  // "auto" = idioma de la guía; si el usuario elige otro, manda su elección.
  // Esta pantalla se remonta al cambiar de fuente (key), así que vuelve a "auto".
  const [eleccion, setEleccion] = useState<EleccionIdioma>("auto");
  const idioma: IdiomaFase = eleccion === "auto" ? idiomaGuia : eleccion;

  // Slide que la persona está revisando; se queda hasta que vuelve al directo o usa un control.
  // Controlado desde arriba si llega onVerSlide (modo Servidor); si no, estado propio (modo Grabación).
  const [slideLocal, setLocal] = useState<number | null>(null);
  const controlado = onVerControlado !== undefined;
  const slideManual = controlado ? (slideControlado ?? null) : slideLocal;
  const setManual = controlado ? onVerControlado : setLocal;
  // Estado que se muestra: el del reductor con el slide manual aplicado (misma referencia si no hay).
  // Con otra paleta elegida después de aprobar, los fondos de los eventos se ven en la paleta nueva.
  const estadoVista = useMemo(
    () => aplicarSlideManual(estadoConAjustes(vista.estado, ajustes), slideManual),
    [vista.estado, slideManual, ajustes],
  );
  // Vista para el lienzo: igual que la del reproductor pero con el estado que se muestra.
  const vistaLienzo = useMemo<VistaReproductor>(
    () => ({ ...vista, estado: estadoVista }),
    [vista, estadoVista],
  );
  // Suelta la elección manual; se llama antes de cualquier acción que mueva la reproducción.
  const soltarManual = () => setManual(null);

  // NUEVO (9B-3): el aviso de fallo solo se muestra cuando la reproducción ya alcanzó el último
  // evento recibido (si no, el avatar diría "interrumpida" sobre un evento viejo).
  const fallidoVisible = runFallido && vista.aplicados >= vista.total;

  // T3: el lienzo usa exactamente el alto que queda en la ventana (sin scroll), descontando miniaturas y controles.
  const raiz = useRef<HTMLDivElement>(null);
  const poster = esPoster(vista.estado);
  const rotulo = useRotulo(runId, vista.estado);
  // PO1-c5: con «Reel» solo no hay miniaturas ni slides que tocar: solo el Reel.
  const reelSolo = vista.estado.run?.reel === "principal";
  // La columna se queda ancha también en la pestaña del Reel: al cambiar de pieza nada se corre.
  const conRetoques = aprobado && ajustes !== null && retoques !== undefined && !reelSolo;
  const retocar = conRetoques && !escenario;
  const ancha = conRetoques || Boolean(ajusteReel);
  useLayoutEffect(() => {
    const el = raiz.current;
    if (!el) return;
    const calcular = () => {
      // En pantallas angostas las columnas se apilan y el lienzo usa todo el ancho: no se fija alto.
      if (window.innerWidth < ANCHO_ESTUDIO) return el.style.removeProperty("--alto-lienzo");
      const centro = el.querySelector<HTMLElement>(".columna-carrusel");
      const controles = el.querySelector<HTMLElement>(".columna-carrusel .controles");
      if (!centro) return;
      const arriba = centro.getBoundingClientRect().top + window.scrollY;
      const libre = window.innerHeight - arriba - (controles?.offsetHeight ?? 90) - 36;
      // Las miniaturas miden ~1/6 del ancho del lienzo con forma 4:5, o sea ~0,17 × su alto.
      const porAlto = Math.max(ALTO_LIENZO_MIN, Math.floor(libre / 1.17));
      // Y el ancho: el lienzo (4:5) nunca invade la tarjeta de la izquierda ni los agentes.
      // Se mide con innerWidth (igual que el 100vw del CSS): no cambia cuando aparece la barra de scroll,
      // así el lienzo no entra en un vaivén crecer → barra → achicar → sin barra (titileo).
      const porAncho = Math.floor((window.innerWidth - (ancha ? RESERVA_CON_RETOQUES : RESERVA_LATERALES)) / 0.8);
      const alto = `${Math.min(porAlto, porAncho)}px`;
      if (el.style.getPropertyValue("--alto-lienzo") !== alto) el.style.setProperty("--alto-lienzo", alto);
    };
    calcular();
    window.addEventListener("resize", calcular);
    // Un aviso que aparece arriba (conexión, espera de cupo) baja las columnas: se vuelve a medir.
    const observador = new ResizeObserver(calcular);
    observador.observe(el);
    return () => {
      window.removeEventListener("resize", calcular);
      observador.disconnect();
    };
  }, [ancha]);

  return (
    // T3 «estudio»: izquierda «Revisión» (el slide tocado y la aprobación), centro «Carrusel» (lienzo, miniaturas y
    // controles, siempre juntos y sin scroll), derecha «Equipo» (los agentes en vertical, en el orden del proceso).
    // En pantallas angostas se apilan: carrusel, equipo, revisión.
    <div ref={raiz} className="pantalla pantalla-estudio" data-pieza={poster ? "poster" : reelSolo ? "reel" : undefined}
      data-retocar={ancha ? "" : undefined}
      data-fase={vista.estado.final ? "final" : vista.estado.revision ? "decidir" : undefined}>
      {arriba && <div className="estudio-arriba">{arriba}</div>}
      <div className="columna-revision">
        {slideManual !== null ? (
          <RevisionSlide estado={vista.estado} slide={slideManual} onVolver={soltarManual} runId={runId} />
        ) : (
          // Con el run terminado, lo primero es la descarga: la pista va debajo y la tarjeta queda a la altura del lienzo.
          // PO1-c4: un póster es una sola página: no hay miniaturas que elegir y la pista sobra.
          !vista.estado.final && !poster && !reelSolo && <p className="revision-pista">Toca una miniatura para revisar ese slide.</p>
        )}
        {lateral}
        {slideManual === null && vista.estado.final && !escenario && !poster && !reelSolo && (
          <p className="revision-pista">Toca una miniatura para revisar ese slide.</p>
        )}
      </div>
      <div className="columna-carrusel" data-rotulo={rotulo}>
      {selector}
      {escenario}
      {!escenario && errorSvg && <p role="alert">No se pudo cargar el diseño: {errorSvg}</p>}
      {!escenario && !svg && !errorSvg && <p>Cargando el diseño…</p>}
      {!escenario && svg && !errorSvg && (
        <Lienzo vista={vistaLienzo} svg={svg} idioma={idioma} runFallido={fallidoVisible} revisando={slideManual !== null} />
      )}

      {/* Miniaturas: al hacer clic se ve ese slide como está, mientras el run sigue por detrás. */}
      {!escenario && svg && !errorSvg && (
        <TiraMiniaturas
          svg={svg}
          estado={estadoVista}
          idioma={idioma}
          onVerSlide={setManual}
        />
      )}
      {!escenario && (
      <div className="controles">
        <div className="fila">
          {/* Alterna entre reproducir y pausar según el estado actual. */}
          {/* Acción principal de la fila: relleno; Reiniciar y la velocidad quedan secundarios. */}
          <button
            type="button"
            className="boton-primario boton-icono"
            // Ícono para que la fila entre al lado del lienzo; el nombre lo dicen el lector y el tooltip.
            aria-label={vista.reproduciendo ? "Pausar" : "Reproducir"}
            title={vista.reproduciendo ? "Pausar" : "Reproducir"}
            onClick={() => {
              soltarManual();
              // Reproduciendo: pausa; en pausa: reproduce.
              if (vista.reproduciendo) {
                reproductor.pausar();
              } else {
                reproductor.reproducir();
              }
            }}
          >
            <span aria-hidden="true">{vista.reproduciendo ? "⏸" : "▶"}</span>
          </button>
          <button
            type="button"
            className="boton-icono"
            aria-label="Reiniciar"
            title="Reiniciar"
            onClick={() => {
              soltarManual();
              reproductor.reiniciar();
            }}
          >
            <span aria-hidden="true">↺</span>
          </button>

          {/* Un botón por velocidad (1x, 2x, 3x). En modo Servidor, elegir una repite el run guardado
              animado a ese ritmo (el servidor espacia los eventos; un run en curso sigue a su paso). */}
          <div className="grupo-velocidad" role="group" aria-labelledby="etiqueta-velocidad">
            <span id="etiqueta-velocidad" className="grupo-etiqueta">Velocidad</span>
            {VELOCIDADES.map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={vista.velocidad === v}
                onClick={() => {
                  soltarManual();
                  reproductor.velocidad(v);
                }}
              >
                {v}x
              </button>
            ))}
          </div>
        </div>

        {/* Seek por índice de evento: 0 = inicio, total = todo aplicado (en vivo, total crece). */}
        <input
          type="range"
          aria-label="Avance de la construcción"
          min={0}
          max={vista.total}
          value={vista.aplicados}
          disabled={vista.total === 0}
          onChange={(e) => {
            soltarManual();
            reproductor.irA(Number(e.currentTarget.value));
          }}
        />
        <p className="estado">
          Paso {vista.aplicados} de {vista.total} · slide {estadoVista.slideActivo}
          {vista.terminado ? " · terminado" : ""}
        </p>
      </div>
      )}

      </div>

      {estreno && onCerrarEstreno && runId && svg && !errorSvg && mereceEstreno(vista.estado) && (
        <Estreno svg={svg} estado={estadoVista} runId={runId} onCerrar={onCerrarEstreno} />
      )}
      <div className="columna-equipo">
      {/* Selector del idioma de las etiquetas (letrero, agentes y tarjeta del revisor). */}
      <div className="idioma-fila">
        <select
          className="idioma-select"
          aria-label="Idioma de las etiquetas"
          value={eleccion}
          onChange={(e) => setEleccion(leerEleccion(e.currentTarget.value))}
        >
          <option value="auto">Guía (auto)</option>
          <option value="es">Español</option>
          <option value="pt-BR">Português</option>
        </select>
      </div>

      {equipo ?? <MesaAgentes estado={vista.estado} idioma={idioma} relevo={relevo} />}
      <KiraDice estado={vista.estado} idioma={idioma} />

      {/* Retocar la pieza aprobada (idea de Frank): a la izquierda se publica, al centro se mira y acá se ajusta, viendo
          el cambio al lado. En la pestaña del Reel no va: cambiaría el carrusel, que ahí no se ve. */}
      {retocar && (
        <section className="retoques" aria-label="Ajusta tu pieza">
          <h2 className="retoques-titulo">Ajusta tu pieza</h2>
          <CorregirTexto
            aprobado={vista.estado}
            corregidos={ajustes?.textos ?? []}
            slide={slideManual}
            onVerSlide={setManual}
            onGuardar={retoques.corregir}
          />
          {vista.estado.plantilla && (
            <RetocarDiseno
              pieza={poster ? "póster" : "carrusel"}
              plantillaId={vista.estado.plantilla.plantilla_id}
              efecto={ajustes?.efecto ?? vista.estado.plantilla.efecto ?? "ninguno"}
              variante={ajustes?.variante?.id ?? vista.estado.plantilla.variante?.id ?? null}
              error={retoques.error}
              onCambiar={(c) => void retoques.cambiar(c)}
            />
          )}
        </section>
      )}
      {ajusteReel && (
        <section className="retoques" aria-label="Ajusta tu Reel">
          <h2 className="retoques-titulo">Ajusta tu Reel</h2>
          {ajusteReel}
        </section>
      )}
      </div>
    </div>
  );
}

// Modo "Grabación local": elige un archivo de contracts/recordings y lo reproduce.
function ModoGrabacion() {
  // Los nombres de grabación se leen una sola vez.
  const nombres = useMemo(() => listarGrabaciones(), []);
  const [nombre, setNombre] = useState(nombres[0] ?? "");

  const [reproductor, setReproductor] = useState<Reproductor | null>(null);
  const [errorGrabacion, setErrorGrabacion] = useState<string | null>(null);
  // Idioma de la guía de la grabación elegida (por defecto español).
  const [idiomaGuia, setIdiomaGuia] = useState<IdiomaFase>("es");

  // Crea el reproductor al elegir una grabación y lo destruye al cambiar o desmontar.
  useEffect(() => {
    // Sin grabaciones disponibles no hay nada que crear.
    if (nombre === "") return;
    let creado: Reproductor | null = null;

    try {
      const lista = cargarGrabacion(nombre).eventos;
      creado = crearReproductor(lista);
      // El idioma de la guía sale de los eventos, así el evento 0 ya lo muestra bien.
      setIdiomaGuia(idiomaDeGuia(lista));
      setReproductor(creado);
      setErrorGrabacion(null);
    } catch (e) {
      // Una grabación inválida o una secuencia con problemas se muestra, no se oculta.
      setReproductor(null);
      setIdiomaGuia("es");
      setErrorGrabacion(mensaje(e));
    }

    return () => {
      creado?.destruir();
    };
  }, [nombre]);

  return (
    <>
      <label className="selector">
        Grabación
        <select value={nombre} onChange={(e) => setNombre(e.currentTarget.value)}>
          {nombres.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </label>

      {nombres.length === 0 && <p role="alert">No hay grabaciones en contracts/recordings.</p>}
      {errorGrabacion && <pre role="alert">{errorGrabacion}</pre>}

      {/* La clave por nombre reinicia el lienzo completo al cambiar de grabación. */}
      {reproductor && (
        <Pantalla
          key={nombre}
          reproductor={reproductor}
          idiomaGuia={idiomaGuia}
        />
      )}
    </>
  );
}

// Pantalla de una fuente en vivo ya creada: estado de la conexión y el lienzo.
function PantallaServidor({
  fuente,
  runId,
  accionesRun,
  onCrear,
}: {
  fuente: FuenteEnVivo;
  runId: string;
  accionesRun: HTMLElement | null;
  onCrear: () => void;
}) {
  const vivo = useEnVivo(fuente);
  // El estado del reductor decide si hay que pedir una aprobación a la persona.
  const recibido = useReproductor(fuente).estado;
  // Con la pieza aprobada, lo que se descarga, se imprime y va al Reel lleva los textos corregidos después.
  const retoques = useAjustesRun(runId, recibido.final?.estado_final.startsWith("aprobada") ?? false);
  const estado = useMemo(() => estadoConTextos(recibido, retoques.ajustes), [recibido, retoques.ajustes]);
  // Con el buffer vacío todavía no hay guía de la cual sacar el idioma.
  const idiomaGuia: IdiomaFase = vivo.eventos.length === 0 ? "es" : idiomaDeGuia(vivo.eventos);
  // UX Paso 2: el slide en revisión vive acá para que la barra de decisión pueda saltar a un slide rojo.
  const [slideManual, setManual] = useState<number | null>(null);
  // LZ1 · pieza activa del escenario único. El video solo existe con el carrusel aprobado.
  // PO1-c5: con «Reel» solo, al aprobar se va directo al Reel (la persona puede volver al guion con la pestaña).
  const reelSolo = estado.run?.reel === "principal";
  const [piezaElegida, setPieza] = useState<Pieza | null>(null);
  const conVideo = videoDisponible(estado);
  // Pedido de Frank (2026-12-15): con «Póster» o «Carrusel» solo no aparece la pestaña del Reel (la persona decidió en
  // el formulario). Queda «＋ Hacer un Reel con este…» en la descarga: al tocarlo aparecen las pestañas y se abre el Reel.
  const pidioReel = estado.run?.reel !== undefined;
  // RV3i: al tocarlo, primero se elige (estilo, música, letras) y después el Reel se arma a la vista. null = no se pidió.
  // RV4: con «Carrusel + Reel» también se elige primero (su pestaña ya está a la vista, con lo del formulario marcado).
  const [etapaElegida, setEtapaReel] = useState<EtapaReel | null>(null);
  const [pedidoReel, setPedidoReel] = useState<PedidoReel | null>(null);
  const reelAPedido = etapaElegida !== null;
  // RV8: «Reel» solo abre con el Reel aprobado ya puesto. Si no se puede mostrar, se elige otro; null = todavía se está leyendo.
  const deFabrica = useMemo(() => (reelSolo && conVideo ? reelDeFabrica(estado, retoques.ajustes) : null), [reelSolo, conVideo, estado, retoques.ajustes]);
  const sinReelPuesto = retoques.ajustes !== null && deFabrica === null && reelGuardado(retoques.ajustes) === null;
  const etapaReel: EtapaReel | null = etapaElegida ?? (pidioReel && (!reelSolo || (conVideo && sinReelPuesto)) ? "elegir" : null);
  const rotulo = useRotulo(runId, recibido);
  const nombrePieza: NombrePieza = reelSolo ? "Reel" : esPoster(estado) ? "póster" : "carrusel";
  const conPestanas = conVideo && !reelSolo && (pidioReel || reelAPedido);
  const pieza: Pieza = conVideo ? (piezaElegida ?? (reelSolo ? "video" : "carrusel")) : "carrusel";
  // RV1: con «Reel» solo, la aprobación aparece recién cuando el Reel terminó de armarse y se estrenó.
  const [reelEstrenado, setReelEstrenado] = useState(false);
  useEffect(() => setReelEstrenado(false), [runId]);
  const aprobacionEnEspera = reelSolo && !conVideo && estado.revision !== null && !reelEstrenado;
  // Las letras del Reel que se cambian mirándolo; con un Reel a pedido viven en su pedido (así «Elegir otro estilo» las recuerda).
  const [letraReel, setLetraReel] = useState<LetraReel | null>(null);
  useEffect(() => setLetraReel(null), [runId]);
  // Se guarda con la pieza: al recargar (o en otra computadora) vuelve la que se eligió.
  const letraDelReel = useMemo(() => letraReel ?? letraGuardada(retoques.ajustes), [letraReel, retoques.ajustes]);
  const elegirLetraReel = (letra: LetraReel) => {
    setLetraReel(letra);
    const nueva = paraGuardar(letra);
    if (JSON.stringify(nueva) !== JSON.stringify(retoques.ajustes?.reel ?? {})) void retoques.cambiar({ reel: nueva });
  };
  const estadoVideo = useMemo(
    () => (pedidoReel ? conPedido(estado, pedidoReel) : conLetraReel(estado, letraDelReel)),
    [estado, pedidoReel, letraDelReel],
  );
  // Al elegir, el formulario ya trae las letras; mientras se arma, no hay qué cambiar.
  const conLetrasReel = pieza === "video" && etapaReel === "estrenado";
  const video = useEstudioVideo(estadoVideo, runId, pedidoReel?.fotos);
  // RV5: el Reel armado se guarda con la pieza; al abrirla de nuevo está como quedó.
  const errorAlGuardar = useReelGuardado({
    runId, ajustes: retoques.ajustes, textosPieza: estado.lienzo.textos, video, pedido: pedidoReel, sinTocar: etapaElegida === null, deFabrica,
    alRecuperar: (pedido) => {
      setPedidoReel(pedido);
      setEtapaReel("estrenado");
      // Los Reels armados antes llevaban tus fotos recortadas: se cambian por las enteras, sin pedirle otro guion al Director.
      const { eleccion, fotos } = pedido;
      if (eleccion?.origen !== "mias" || !fotos || fotosAlDia(fotos, eleccion)) return;
      void prepararFotos(runId, eleccion, huecosDelReel(estado).length).then((r) => r.ok && setPedidoReel((p) => p && { ...p, fotos: r.datos }));
    },
  });
  const [pausaReel, setPausaReel] = useState(0);
  const armarReel = (pedido: PedidoReel) => {
    setPedidoReel(pedido);
    elegirLetraReel(pedido);
    video.armarCon(pedido.estilo, pedido.pista);
    setEtapaReel("armar");
  };
  // Un evento que no cumple los contratos de ESTA pestaña puede ser solo una pestaña vieja: se pregunta la versión y,
  // si es eso, se recarga sola (el cartel lo avisa) en vez de mostrar el error. Si no, el error queda a la vista.
  const [pestanaVieja, setPestanaVieja] = useState(false);
  const errorDeContrato = vivo.mensaje?.startsWith("Evento inválido") ?? false;
  useEffect(() => {
    if (errorDeContrato) void revisarVersion().then(setPestanaVieja);
  }, [errorDeContrato]);
  // P2a: si la conexión falla sin haber recibido nada, se pregunta si el run existe para dar un mensaje claro
  // (el navegador no deja leer el 404 del SSE y el texto técnico parecía una falla).
  const [noExiste, setNoExiste] = useState(false);
  const sinNada = vivo.conexion === "error" && vivo.eventos.length === 0;
  useEffect(() => {
    if (!sinNada) return;
    let vigente = true;
    void runExiste(runId).then((existe) => vigente && setNoExiste(!existe));
    return () => {
      vigente = false;
    };
  }, [sinNada, runId]);

  // UF3 · En qué momento está, para ofrecer cancelar, repetir o borrar. Al decidir no: ahí manda su tarjeta.
  const final = recibido.final?.estado_final;
  const momento: Momento | null = final ? (final.startsWith("aprobada") ? "bien" : "mal")
    : vivo.conexion === "error" ? (noExiste || pestanaVieja ? null : "mal") : recibido.revision ? null : "curso";
  // Se fue a otra pestaña mientras se generaba: el título le avisa que ya puede decidir.
  const porDecidir = recibido.revision !== null && !final;
  useEffect(() => (porDecidir ? avisarEnPestana("Tu pieza está lista") : undefined), [porDecidir]);

  // E2 · Se estrena una vez, al aprobar; reabrir la pieza no lo repite.
  const [recienAprobada, setRecienAprobada] = useState(false);
  const estrenar = () => {
    setManual(null);
    setRecienAprobada(true);
  };
  const cerrarEstreno = () => setRecienAprobada(false);

  // Viene de «Mis piezas»: su portada ya está en el navegador, así que se ve algo desde el primer momento.
  const portada = portadaVista(runId);
  if (portada && vivo.eventos.length === 0 && vivo.conexion !== "error") return <AbriendoPieza portada={portada} />;

  // Aprobación humana (lateral): solo aparece mientras el run espera la decisión (y deja un aviso si se editó algo).
  return (
    <Pantalla
      reproductor={fuente}
      idiomaGuia={idiomaGuia}
      runFallido={vivo.conexion === "error"}
      runId={runId}
      slideManual={slideManual}
      onVerSlide={setManual}
      retoques={retoques}
      estreno={recienAprobada}
      onCerrarEstreno={cerrarEstreno}
      arriba={
        <>
          {/* UX3: «Conectada» y «Finalizada» son ruido técnico, y el error tiene su propio aviso: solo se avisa la espera. */}
          {(vivo.conexion === "conectando" || vivo.conexion === "reconectando") && (
            <p className="estado" role="status">
              {ETIQUETA_CONEXION[vivo.conexion]}
            </p>
          )}
          {/* Errores y avisos del canal: visibles, nunca ocultos. */}
          {noExiste ? (
            <p role="alert" className="aviso-run-perdido">
              Esta pieza ya no está en el servidor. Toca <strong>«← Crear otro»</strong> para empezar de nuevo.
            </p>
          ) : (
            vivo.mensaje && !pestanaVieja && (vivo.conexion === "error" ? (
              // En palabras de la persona; el texto técnico queda a un toque, para mandarlo a soporte.
              <div role="alert" className="aviso-run-perdido">
                Algo falló y esta pieza no pudo continuar. Recarga la página; si sigue igual, toca <strong>«← Crear otro»</strong>.
                <details>
                  <summary>Ver el detalle</summary>
                  <pre>{vivo.mensaje}</pre>
                </details>
              </div>
            ) : (
              <p role="status" className="estado">{vivo.mensaje}</p>
            ))
          )}
          {/* Silencio largo con el run abierto (p. ej. espera de cupo de Groq): que no parezca congelado. */}
          <AvisoEspera estado={estado} />
          {/* SD3a: si el servidor tiene todos los turnos ocupados, el run espera en la fila: que se vea el lugar. */}
          <AvisoFila estado={estado} runId={runId} />
        </>
      }
      selector={conPestanas ? <SelectorPieza pieza={pieza} alElegir={setPieza} rotulo={rotulo} reel={reelSolo} /> : undefined}
      escenario={
        reelSolo && !conVideo ? (
          // c5-6a: mientras se escribe y hasta aprobarlo, el Reel armándose en vivo (no el carrusel por dentro).
          <Suspense fallback={<p className="panel-video-ayuda">Preparando tu Reel…</p>}>
            <ReelEnVivo estado={estado} onEstreno={setReelEstrenado} />
          </Suspense>
        ) : pieza !== "video" ? undefined : etapaReel !== null ? (
          <ReelAPedido runId={runId} estado={estadoVideo} video={video} nombre={nombrePieza} conRepeticion={reelSolo} pedido={pedidoReel} etapa={etapaReel} irA={setEtapaReel} onArmar={armarReel} pausa={pausaReel}
            musica={pedidoReel && (
              <Suspense fallback={null}>
                <MusicaDelReel
                  pista={video.pista}
                  sugerida={video.sugerida}
                  elegir={(id) => {
                    video.elegirMusica(id);
                    setPedidoReel({ ...pedidoReel, pista: id });
                  }}
                  alEscuchar={() => setPausaReel((n) => n + 1)}
                />
              </Suspense>
            )}
          />
        ) : (
          <p className="panel-video-ayuda" role="status">Preparando tu Reel…</p>
        )
      }
      equipo={pieza === "video" && etapaReel === "armar" && video.director.fase !== "inactivo" ? <EquipoVideo video={video} /> : undefined}
      ajusteReel={conLetrasReel ? (
        <>
          {etapaReel === "estrenado" && pedidoReel && video.guion && (
            <CorregirTexto
              aprobado={recibido}
              corregidos={retoques.ajustes?.textos ?? []}
              slide={null}
              onVerSlide={() => undefined}
              onGuardar={retoques.corregir}
              delReel={{ campos: camposDelReel(video.guion, estado.lienzo.textos), pieza: nombrePieza === "Reel" ? null : nombrePieza }}
            />
          )}
          <LetrasDelReel
            titulo="Letras del Reel"
            ayuda="Toca un efecto y lo ves al instante en el video. El MP4 se descarga así. Los textos no cambian."
            principal={reelSolo}
            pieza={{ nombre: esPoster(estado) ? "póster" : "carrusel", efecto: estado.plantilla?.efecto }}
            video={{
              estilo: video.estilo,
              pista: null,
              efecto: estadoVideo.run?.reel_efecto ?? (reelSolo ? estado.plantilla?.efecto : undefined),
              efectoEn: estadoVideo.run?.reel_efecto_en ? [...estadoVideo.run.reel_efecto_en] : undefined,
            }}
            onCambiar={({ efecto, efectoEn }) => {
              if (pedidoReel) setPedidoReel({ ...pedidoReel, efecto, efectoEn });
              elegirLetraReel({ efecto, efectoEn });
            }}
          />
          {retoques.error && <p role="alert" className="panel-aprobacion-errores">No pudimos guardar la letra: {retoques.error}</p>}
          {errorAlGuardar && <p role="alert" className="panel-aprobacion-errores">{errorAlGuardar}</p>}
        </>
      ) : undefined}
      lateral={
        <>
          {/* P1: con el carrusel aprobado, lo primero es poder bajarlo. */}
          <PanelDescarga
            // Al corregir un texto el Reel hecho ya no sirve, y al bajar uno nuevo queda ese: la fila vuelve a preguntar.
            key={JSON.stringify([retoques.ajustes?.textos ?? [], video.mp4.fase === "listo"])}
            estado={estado}
            runId={runId}
            reelPedido={pidioReel}
            reelArmado={pedidoReel !== null}
            reelALaVista={
              reelSolo ? (
                <DescargaDelReel
                  video={video}
                  espera={etapaReel === "armar" ? "Se está armando…" : pedidoReel ? undefined : etapaReel === "elegir" ? "Primero elige el diseño" : "Preparando…"}
                />
              ) : pieza === "video" && etapaReel === "estrenado" && pedidoReel ? <DescargaDelReel video={video} /> : undefined
            }
            alHacerReel={
              conVideo && !reelSolo && pieza !== "video"
                ? () => {
                    if (pedidoReel === null) setEtapaReel("elegir");
                    else if (etapaElegida === "elegir") setEtapaReel("estrenado");
                    setPieza("video");
                  }
                : undefined
            }
          />
          {aprobacionEnEspera ? (
            <p className="panel-video-ayuda aprobacion-en-espera" role="status">
              Mira cómo se arma tu Reel: la aprobación aparece cuando se estrena.
            </p>
          ) : (
            <PanelAprobacion estado={estado} runId={runId} slideActivo={slideManual} onIrSlide={setManual} onAprobada={estrenar} />
          )}
          {/* Control del slide terminado: mide el dibujo real de cada slide y avisa al semáforo. */}
          <ControlDibujo estado={estado} runId={runId} />
          {/* M4: el respaldo de lo publicado; su botón va arriba a la derecha, en la barra del run. */}
          <ReporteImpresion estado={estado} destino={accionesRun} />
          {momento && accionesRun && createPortal(
            <AccionesPieza key={momento} runId={runId} momento={momento} onRepetir={onCrear} onBorrada={onCrear} />, accionesRun,
          )}
        </>
      }
    />
  );
}

/** El run de la dirección (`#/run/<id>`), siempre al día con el botón «atrás» y con los enlaces guardados. `ejemplo`: E1. */
function useRunDeLaDireccion(): [string, (id: string) => void, boolean] {
  const [direccion, setDireccion] = useState(() => window.location.hash);
  useEffect(() => {
    const alCambiar = () => setDireccion(window.location.hash);
    window.addEventListener("hashchange", alCambiar);
    return () => window.removeEventListener("hashchange", alCambiar);
  }, []);
  // Asignar el hash agrega una entrada al historial: «atrás» vuelve a la pantalla anterior.
  const ir = (id: string) => {
    window.location.hash = hashDeRun(id);
    window.scrollTo({ top: 0 });
  };
  return [runDeHash(direccion), ir, direccion === HASH_EJEMPLO];
}

// Modo "Servidor" (T1): dos pantallas. «Crear» = el formulario; «Construcción» = el run en vivo, con su dirección.
function ModoServidor() {
  const [runActivo, irARun, ejemplo] = useRunDeLaDireccion();
  if (ejemplo) return <PantallaEjemplo onCrear={() => irARun("")} />;
  return runActivo === "" ? (
    <PantallaCrear onIniciado={irARun} />
  ) : (
    <PantallaConstruccion key={runActivo} runId={runActivo} onNuevo={() => irARun("")} />
  );
}

// E1 · El ejemplo de un toque: la misma pantalla de construcción, con una grabación en lugar del servidor.
function PantallaEjemplo({ onCrear }: { onCrear: () => void }) {
  const [reproductor, setReproductor] = useState<Reproductor | null>(null);
  useEffect(() => {
    const creado = crearReproductor(cargarGrabacion(GRABACION_EJEMPLO).eventos);
    setReproductor(creado);
    window.scrollTo({ top: 0 });
    creado.reproducir(); // ya lo pidió al tocar «Mira un ejemplo»
    return () => creado.destruir();
  }, []);
  return (
    <>
      <div className="barra-construccion">
        <button type="button" className="boton boton--sutil boton-volver" onClick={onCrear}>
          <span aria-hidden="true">←</span> Volver
        </button>
        <span className="run-actual">Ejemplo</span>
      </div>
      {reproductor && <Pantalla reproductor={reproductor} idiomaGuia="es" lateral={<RelatoEjemplo reproductor={reproductor} onCrear={onCrear} />} />}
    </>
  );
}

function RelatoEjemplo({ reproductor, onCrear }: { reproductor: Reproductor; onCrear: () => void }) {
  const { estado } = useReproductor(reproductor);
  const repetir = () => {
    reproductor.reiniciar();
    reproductor.reproducir();
  };
  return <TarjetaEjemplo estado={estado} onCrear={onCrear} onRepetir={repetir} />;
}

// Pantalla «Crear»: elegir fuente, plantilla e idioma y apretar ▶; debajo, «Mis piezas» para abrir una anterior o
// seguir con la idea que propone (vuelve al formulario ya completado).
function PantallaCrear({ onIniciado }: { onIniciado: (runId: string) => void }) {
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null);
  const [vez, setVez] = useState(0); // UF3: «Hacer otra igual» vuelve a abrir el formulario, que lee lo que quedó preparado
  useEffect(() => {
    if (vez > 0) irAlPaso(".selector-entrega");
  }, [vez]);
  return (
    <>
      <AvisoVencimientos />
      <NuevoCarrusel key={vez} onIniciado={onIniciado} enCurso={false} propuesta={propuesta} />
      <MisCarruseles onAbrir={onIniciado} onIdea={(p) => setPropuesta({ ...p })}
        onRepetir={() => {
          setPropuesta(null);
          setVez((v) => v + 1);
        }} />
    </>
  );
}

// Pantalla «Construcción»: la pieza armándose en vivo. «← Crear otro» vuelve a «Crear» (el run sigue en
// el servidor: volver con «adelante» o con el enlace lo muestra de nuevo).
function PantallaConstruccion({ runId, onNuevo }: { runId: string; onNuevo: () => void }) {
  const [fuente, setFuente] = useState<FuenteEnVivo | null>(null);

  // Abre la conexión al entrar y la cierra al salir (la clave por run desmonta la pantalla al cambiar de run).
  useEffect(() => {
    const creada = crearFuenteEnVivo(`/api/runs/${encodeURIComponent(runId)}/eventos`);
    setFuente(creada);
    return () => {
      creada.destruir();
    };
  }, [runId]);

  const [accionesRun, setAccionesRun] = useState<HTMLElement | null>(null);

  return (
    <>
      <div className="barra-construccion">
        <button type="button" className="boton boton--sutil boton-volver" onClick={onNuevo}>
          <span aria-hidden="true">←</span> Crear otro
        </button>
        {/* Acciones del run (hoy «Imprimir reporte»), arriba a la derecha junto al id que certifican. */}
        <span ref={setAccionesRun} className="acciones-run" />
        <span className="run-actual" id="run-en-pantalla">
          Código <code>{runId}</code>
        </span>
      </div>
      {fuente && <PantallaServidor fuente={fuente} runId={runId} accionesRun={accionesRun} onCrear={onNuevo} />}
    </>
  );
}

const VER_MODO = import.meta.env.DEV || new URLSearchParams(globalThis.location?.search ?? "").has("dev");

type Pestana = "lienzo" | "aprendizaje" | "cuenta" | "almacenamiento" | "usuarios"; // las tres últimas se abren desde el menú del avatar (SD1e)

/** `sesion`: quién entró (SD1d) cuando hay cuentas; null con un solo usuario local (sin menú ni «Mi cuenta»). */
export function App({ sesion = null }: { sesion?: SesionApp | null }) {
  const [modo, setModo] = useState<ModoFuente>("servidor"); // P3: se entra directo a generar
  const [pestana, setPestana] = useState<Pestana>("lienzo");
  const [seccion, setSeccion] = useState<Seccion>("perfil");
  useEffect(() => {
    const abrir = () => {
      setSeccion("marca");
      setPestana("cuenta");
      window.scrollTo({ top: 0 });
    };
    window.addEventListener(ABRIR_MARCA, abrir);
    return () => window.removeEventListener(ABRIR_MARCA, abrir);
  }, []);
  return (
    <main className={pestana === "lienzo" ? "app" : "app app-ancha"}>
      <AvisoVersion />
      <header className="app-cabecera">
        <Marca comoTitulo />
        {sesion && (
          <MenuCuenta
            usuario={sesion.usuario}
            alSalir={() => sesion.salir()}
            alIr={(destino) => {
              if (destino === "metricas") return setPestana("aprendizaje");
              if (destino === "almacenamiento" || destino === "usuarios") return setPestana(destino);
              setSeccion(destino === "cuenta" ? "perfil" : destino);
              setPestana("cuenta");
            }}
          />
        )}
      </header>

      {/* Pestañas (M3.2). El lienzo NO se desmonta al ir a Aprendizaje: queda oculto y conserva el run en curso. */}
      <div className="pestanas" role="tablist" aria-label="Secciones">
        {(
          [
            ["lienzo", "Crear"],
            ["aprendizaje", sesion ? "Tus métricas" : "Calidad"],
          ] as const
        ).map(([id, nombre]) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`pestana-${id}`}
            aria-selected={pestana === id}
            aria-controls={`panel-${id}`}
            className={pestana === id ? "pestana pestana-activa" : "pestana"}
            onClick={() => setPestana(id)}
          >
            {nombre}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="panel-lienzo" aria-labelledby="pestana-lienzo" hidden={pestana !== "lienzo"}>
        {/* «Modo» es una herramienta de desarrollo: el usuario solo ve «Generar». Visible en dev o con ?dev. */}
        {VER_MODO && (
          <label className="selector">
            Modo
            <select value={modo} onChange={(e) => setModo(e.currentTarget.value as ModoFuente)}>
              <option value="servidor">Generar (servidor)</option>
              <option value="grabacion">Grabación local (demo)</option>
            </select>
          </label>
        )}

        {/* Cada modo vive en su componente; al cambiar de modo el otro se desmonta y libera su fuente. */}
        {modo === "grabacion" && <ModoGrabacion />}
        {modo === "servidor" && <ModoServidor />}
      </div>

      {/* Se monta solo al abrirla: así pide las métricas frescas cada vez que se entra. */}
      {pestana === "aprendizaje" && (
        <div role="tabpanel" id="panel-aprendizaje" aria-labelledby="pestana-aprendizaje">
          <PanelAprendizaje personal={sesion !== null} alCrear={() => setPestana("lienzo")} />
        </div>
      )}

      {/* SD1e: «Mi cuenta», fuera de las pestañas (se llega desde el avatar); se monta al abrirla para leer la ficha. */}
      {sesion && pestana === "cuenta" && (
        <section className="panel-cuenta" aria-labelledby="titulo-cuenta">
          <h2 id="titulo-cuenta">Mi cuenta</h2>
          <MiCuenta sesion={sesion} seccion={seccion} alCambiarSeccion={setSeccion}
            alCrear={() => { setPestana("lienzo"); window.scrollTo({ top: 0 }); }} />
        </section>
      )}

      {/* SD2: solo el administrador (el servidor responde 403 a los demás). */}
      {sesion?.usuario.admin && pestana === "almacenamiento" && <Almacenamiento />}
      {sesion?.usuario.admin && pestana === "usuarios" && <Usuarios />}
    </main>
  );
}