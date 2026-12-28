/**
 * PanelAprobacion.tsx — Panel de la aprobación humana (HITL) en modo Servidor.
 * Aparece mientras el run espera la decisión: muestra el sello de la revisión, un cuadro de texto por campo
 * y los botones «Aprobar» / «Aprobar con cambios» y «Rechazar» (que pide el motivo). Los eventos `editada`,
 * `aprobada`, `rechazada` y `run_finalizada` los
 * emite el servidor y llegan por el SSE: el panel solo envía la decisión y muestra los motivos si la rechaza.
 * Arriba va UN mensaje con lo que dice el semáforo del servidor (UX1, `mensajeDecision.ts`). En rojo lo principal es
 * arreglar; «Aprobar sin arreglar» queda detrás de un paso, pide el motivo y el run queda marcado «sin visto bueno».
 */
import { useEffect, useRef, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import {
  camposEditables,
  cuerpoDecision,
  cuerpoRechazo,
  enviarAprobacion,
  esperaAprobacion,
  necesitaExcepcion,
  pedirConsejo,
  pedirRevisionVisual,
  pedirInforme,
  RECHAZO_VACIO,
} from "./aprobacion.ts";
import type { CuerpoDecision, CuerpoRechazo, Informe } from "./aprobacion.ts";
import { InformeSemaforo } from "./InformeSemaforo.tsx";
import { AccesoFijo } from "./AccesoFijo.tsx";
import { mensajeDecision } from "./mensajeDecision.ts";
import { cuerpoTodosLosRojos, esTopeReverificacion, pedirReverificacion, resumenTodosLosRojos } from "./reverificar.ts";
import { FormularioRechazo } from "./FormularioRechazo.tsx";
import { BarraDecision } from "./BarraDecision.tsx";
import { esMotivoDeDiseno } from "./ajustesRun.ts";
import { POSES_KIRA } from "./mascota/poses.ts";

const REINTENTOS_REANUDADA = 8;
const ESPERA_REANUDADA_MS = 2500;
const SONDEO_ROJOS_MS = 1500;
import { NombrePieza, nombrePieza, piezaVisible, unidadDe } from "./fase.ts";

export function PanelAprobacion({
  estado,
  runId,
  slideActivo,
  onIrSlide,
  onAprobada,
}: {
  estado: Estado;
  runId: string;
  // UX Paso 2: para que el semáforo de la barra salte a un slide y lo resalte. Opcional (p. ej. en tests).
  slideActivo?: number | null;
  onIrSlide?: (slide: number) => void;
  // E2: la persona aprobó aquí y ahora (no es una pieza vieja que se reabre).
  onAprobada?: () => void;
}) {
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [motivos, setMotivos] = useState<readonly string[]>([]);
  // null: no se está rechazando; si no, lo que la persona lleva escrito.
  const [rechazo, setRechazo] = useState<typeof RECHAZO_VACIO | null>(null);

  // undefined: cargando; null: no se pudo obtener.
  const [informe, setInforme] = useState<Informe | null | undefined>(undefined);
  const [excepcion, setExcepcion] = useState("");
  const [sinArreglar, setSinArreglar] = useState(false); // la persona abrió «Aprobar sin arreglar»
  const [intento, setIntento] = useState(0);
  // Asesor: null = sin pedir; "confirmando" = mostrando el aviso; "consultando" = esperando a Cloudflare.
  const [consejo, setConsejo] = useState<null | "confirmando" | "consultando">(null);
  // Crítico visual (F4 tanda 3): true mientras mira los slides armados.
  const [mirando, setMirando] = useState(false);
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  // «Corregir todos los rojos»: slides pedidos mientras el agente trabaja; al terminar, el resumen.
  const [todos, setTodos] = useState<readonly number[] | null>(null);
  const [resumenTodos, setResumenTodos] = useState<string | null>(null);
  const [topeTodos, setTopeTodos] = useState(false);
  const esperando = esperaAprobacion(estado);

  // Mientras el agente corrige todos los rojos se sondea el semáforo hasta que el servidor dice que terminó.
  useEffect(() => {
    if (todos === null) return;
    let cancelado = false;
    const id = window.setInterval(() => {
      void pedirInforme(runId).then((i) => {
        if (cancelado || i === null || i.reverificando) return;
        cancelado = true;
        window.clearInterval(id);
        setInforme(i);
        setResumenTodos(resumenTodosLosRojos(todos, i, unidadDe(estadoRef.current).varios));
        setTodos(null);
      });
    }, SONDEO_ROJOS_MS);
    return () => {
      cancelado = true;
      window.clearInterval(id);
    };
  }, [todos, runId]);

  useEffect(() => {
    if (!esperando) return;
    let cancelado = false;
    setInforme(undefined);
    void pedirInforme(runId).then((i) => {
      if (!cancelado) setInforme(i);
    });
    return () => {
      cancelado = true;
    };
  }, [esperando, runId, intento]);

  // Llegaron eventos nuevos (una re-verificación, el asesor): el semáforo se vuelve a pedir sin parpadear, así el
  // panel nunca muestra el texto viejo de un slide.
  const ultimoSeq = estado.ultimoSeq;
  useEffect(() => {
    if (!esperando) return;
    let cancelado = false;
    void pedirInforme(runId).then((i) => {
      if (!cancelado && i) setInforme(i);
    });
    return () => {
      cancelado = true;
    };
  }, [esperando, runId, ultimoSeq]);

  // Recién reanudado tras un reinicio, el servidor puede estar rearmando al revisor y al corrector: se vuelve a
  // preguntar unas veces y, si lo logró, vuelven «Que lo corrija el agente», el asesor y el crítico visual.
  const reintentosReanudada = useRef(0);
  useEffect(() => {
    if (!esperando || !informe?.reanudada || reintentosReanudada.current >= REINTENTOS_REANUDADA) return;
    const id = window.setTimeout(() => {
      reintentosReanudada.current += 1;
      void pedirInforme(runId).then((i) => i && setInforme(i));
    }, ESPERA_REANUDADA_MS);
    return () => window.clearTimeout(id);
  }, [esperando, informe, runId]);

  // Tras decidir, el panel se reemplaza por un aviso con lo que quedó editado a mano.
  if (estado.decision !== null || estado.final !== null) {
    const rechazado = estado.decision?.rechazo;
    if (rechazado !== undefined) {
      return (
        <aside className="panel-aprobacion panel-aprobacion-cerrado" role="status">
          {NombrePieza(estado)} rechazado{rechazado.slide === undefined ? "" : ` (${unidadDe(estado).uno.toLowerCase()} ${rechazado.slide})`}: {rechazado.motivo}
        </aside>
      );
    }
    const sinAval = estado.decision?.excepcion;
    if (sinAval !== undefined) {
      return (
        <aside className="panel-aprobacion panel-aprobacion-cerrado" role="status">
          Aprobado por una persona, sin visto bueno: {sinAval.motivo}
        </aside>
      );
    }
    // El plazo venció sin decisión: se dice, en vez de dejar la pantalla sin panel ni explicación.
    if (estado.decision === null && estado.final?.estado_final === "requiere_humano") {
      return (
        <aside className="panel-aprobacion panel-aprobacion-cerrado" role="status">
          Se venció el plazo para decidir y este {nombrePieza(estado)} quedó sin aprobar. Para publicarlo, crea otro con la misma fuente.
        </aside>
      );
    }
    const n = estado.ediciones.length;
    if (n === 0) return null;
    return (
      <aside className="panel-aprobacion panel-aprobacion-cerrado" role="status">
        {n === 1 ? "1 campo editado a mano" : `${n} campos editados a mano`}: no se volvió a verificar contra la fuente.
      </aside>
    );
  }
  if (!esperaAprobacion(estado) || estado.revision === null) return null;

  // Solo para la lista de slides del formulario de rechazo (editar un texto ya no se hace aquí, sino en la revisión).
  const campos = camposEditables(estado);
  const sello = estado.revision.sello;
  // Sin informe no se sabe si hay visto bueno: no se ofrece aprobar. Sin ediciones aquí, solo el rojo pide excepción.
  const enRojo = informe ? necesitaExcepcion(informe, 0) : false;

  async function decidir(cuerpo: CuerpoDecision | CuerpoRechazo, alSalirBien?: () => void) {
    setEnviando(true);
    setMotivos([]);
    const r = await enviarAprobacion(runId, cuerpo);
    setEnviando(false);
    // Si salió bien no hay nada más que hacer: el SSE trae `aprobada` y el panel se reemplaza solo.
    if (r.ok) return alSalirBien?.();
    setMotivos(r.motivos);
    // El semáforo pudo cambiar desde que se cargó (una re-verificación): se vuelve a pedir para decidir con lo actual.
    const actual = await pedirInforme(runId);
    if (actual) setInforme(actual);
  }

  async function consultarAsesor() {
    setConsejo("consultando");
    setMotivos([]);
    const r = await pedirConsejo(runId);
    setConsejo(null);
    // El servidor devuelve el semáforo ya actualizado; las alertas llegan además por el SSE.
    if (r.ok) setInforme(r.informe);
    else setMotivos(r.motivos);
  }

  // Ir a un slide y dejarlo a la vista: en el celular su revisión queda arriba de este panel, fuera de la pantalla.
  function verSlide(slide: number) {
    onIrSlide?.(slide);
    window.setTimeout(() => document.querySelector(".revision-slide")?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }), 60);
  }

  async function corregirTodos(cuerpo: NonNullable<ReturnType<typeof cuerpoTodosLosRojos>>) {
    setMotivos([]);
    setResumenTodos(null);
    const r = await pedirReverificacion(runId, cuerpo);
    if (r.ok) setTodos("slides" in cuerpo ? cuerpo.slides : [cuerpo.slide]);
    else {
      setMotivos(r.motivos);
      if (esTopeReverificacion(r.motivos)) setTopeTodos(true);
    }
  }

  async function revisarFotos() {
    setMirando(true);
    setMotivos([]);
    const r = await pedirRevisionVisual(runId);
    setMirando(false);
    if (r.ok) setInforme(r.informe);
    else setMotivos(r.motivos);
  }

  // Resumen de la última asesoría: cuántas alertas y, si no hubo, el recordatorio de que eso no aprueba nada.
  const asesor = estado.asesor;
  const revisionVisual = estado.revisionVisual;
  // Solo se ofrece si el carrusel tiene alguna foto (si no, no hay nada que mirar).
  const conFotos = Object.values(estado.lienzo.imagenes).some((campos) => Object.keys(campos ?? {}).length > 0);
  const trabajando = enviando || consejo === "consultando" || mirando;
  // PO1-c5: la pantalla nombra lo que la persona pidió (carrusel, póster o Reel).
  const pieza = nombrePieza(estado);
  const reel = piezaVisible(estado) === "reel";
  const mensaje = informe ? mensajeDecision(informe, sello) : null;
  const aprobar = reel ? "✓ Aprobar y hacer el Reel" : `✓ Aprobar ${pieza}`;

  return (
    <aside className="panel-aprobacion" aria-label="Aprobación">
      <h2>{rechazo === null ? `Decidir el ${pieza}` : `Rechazar el ${pieza}`}</h2>
      {reel && rechazo === null && (
        <p className="panel-descarga-ayuda">
          Mira tu Reel: cada texto ya está verificado contra la fuente. Al aprobarlo, se hace el video final.
        </p>
      )}
      {rechazo !== null && (
        <FormularioRechazo
          valor={rechazo}
          slides={[...new Set(campos.map((c) => c.slide))]}
          pieza={pieza}
          deshabilitado={enviando}
          alCambiar={setRechazo}
        />
      )}
      {/* Rechazar por el color o las letras tira un carrusel verificado: Kira avisa que se puede aprobar y retocar. */}
      {rechazo !== null && piezaVisible(estado) === "carrusel" && esMotivoDeDiseno(rechazo.motivo) && (
        <div className="aviso-kira" role="status">
          <img src={POSES_KIRA.senala.href} alt="" className="aviso-kira-pose" />
          <p>
            <strong>Kira:</strong> ¿Era solo el color o las letras? Apruébalo y cámbialos después en «Colores» y «Letras
            del carrusel»: no se pierde nada de lo verificado.{" "}
            <button type="button" className="boton boton--secundaria boton--chico" onClick={() => setRechazo(null)}>
              Volver a aprobar
            </button>
          </p>
        </div>
      )}

      {informe === undefined && <p className="panel-aprobacion-aviso">Cargando la revisión…</p>}
      {informe === null && (
        <p className="panel-aprobacion-aviso" role="alert">
          No se pudo cargar la revisión: sin ella no se puede aprobar.{" "}
          <button type="button" className="boton boton--secundaria boton--chico" onClick={() => setIntento((n) => n + 1)}>
            Reintentar
          </button>
        </p>
      )}
      {informe?.reanudada && (
        <p className="panel-aprobacion-aviso" role="status">
          El servidor se reinició mientras este {pieza} esperaba tu decisión: puedes aprobarlo, editarlo o rechazarlo,
          pero ya no volver a verificarlo, pedir opinión al asesor ni revisar las fotos.
        </p>
      )}
      {informe && mensaje && rechazo === null && todos === null && (
        <InformeSemaforo mensaje={mensaje} avisos={informe.slides.filter((s) => s.avisos.length > 0).map((s) => s.slide)}
          hasta={informe.decidir_hasta} unidad={unidadDe(estado)} varios={informe.slides.length > 1} onVer={onIrSlide ? verSlide : undefined} />
      )}
      {informe && !informe.reanudada && rechazo === null && (() => {
        const cuerpo = cuerpoTodosLosRojos(informe);
        const u = unidadDe(estado);
        if (todos !== null) {
          return (
            <p className="panel-todos-rojos-estado" role="status" aria-live="polite">
              El agente está corrigiendo {todos.length} {u.varios}…
            </p>
          );
        }
        return (
          <>
            {resumenTodos !== null && <p className="panel-todos-rojos-estado" role="status">{resumenTodos}</p>}
            {cuerpo !== null && !topeTodos && "slides" in cuerpo && (
              <button
                type="button"
                className="boton boton--principal boton-todos-rojos"
                disabled={trabajando || informe.reverificando === true}
                onClick={() => void corregirTodos(cuerpo)}
                title={`El agente reescribe y vuelve a verificar ${u.los} en rojo de una vez (cuenta como una sola corrección).`}
              >
                ✨ Corregir {unidadDe(estado).los} {cuerpo.slides.length} con el agente
              </button>
            )}
          </>
        );
      })()}

      {/* El resumen del asesor y su confirmación van en el cuerpo; el botón que lo pide vive en la barra de abajo. */}
      {rechazo === null && (asesor || revisionVisual || consejo === "confirmando") && (
        <div className="panel-asesor">
          {revisionVisual && (
            <p className={`panel-asesor-resumen ${revisionVisual.alertas.length > 0 ? "panel-asesor-con-alertas" : ""}`}>
              {revisionVisual.alertas.length === 0
                ? `El crítico visual miró ${revisionVisual.slides_revisados} slide(s) con foto y no vio problemas. Eso no es una aprobación.`
                : `El crítico visual marcó ${revisionVisual.alertas.length} problema(s) en las fotos: mira ${unidadDe(estado).cada} en rojo.`}
            </p>
          )}
          {asesor && (
            <p className={`panel-asesor-resumen ${asesor.alertas.length > 0 ? "panel-asesor-con-alertas" : ""}`}>
              {asesor.alertas.length === 0
                ? `El asesor revisó ${asesor.frases_revisadas} frase(s) y no marcó ninguna. Eso no es una aprobación.`
                : `El asesor marcó ${asesor.alertas.length} frase(s): mira ${unidadDe(estado).cada} en rojo para ver su consejo.`}
            </p>
          )}
          {consejo === "confirmando" && (
            <div className="panel-asesor-confirmar" role="alertdialog" aria-label="Confirmar consulta al asesor">
              <p>Esto envía los textos y las partes de tu documento que los respaldan a Cloudflare (un servicio externo), y tarda cerca de un minuto. ¿Seguir?</p>
              <div className="panel-asesor-botones">
                <button type="button" className="boton boton--sutil" disabled={trabajando} onClick={() => setConsejo(null)}>
                  Cancelar
                </button>
                <button type="button" className="boton boton--ayuda" disabled={trabajando} onClick={() => void consultarAsesor()}>
                  Enviar al asesor
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Comentario opcional plegado: no ocupa lugar hasta que la persona lo quiere escribir. */}
      {rechazo === null && (
        <details className="panel-comentario" open={comentario !== "" ? true : undefined}>
          <summary>＋ Comentario (opcional)</summary>
          <textarea
            rows={2}
            maxLength={400}
            aria-label="Comentario (opcional)"
            value={comentario}
            disabled={enviando}
            onChange={(e) => setComentario(e.currentTarget.value)}
          />
        </details>
      )}

      {/* Los errores del servidor se ven justo encima de la barra, sin tener que bajar hasta los campos. */}
      {motivos.length > 0 && (
        <ul role="alert" className="panel-aprobacion-errores">
          {motivos.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}

      {/* Barra fija al borde inferior: semáforo (salta al slide) + recuento + botones con su jerarquía. En rojo, el
          motivo de la excepción va en la barra, justo encima de «Aprobar carrusel igual»: el dato y la acción juntos. */}
      <BarraDecision
        unidad={unidadDe(estado)}
        slides={informe?.slides.map((s) => ({ slide: s.slide, color: s.color })) ?? []}
        respaldadas={sello.afirmaciones_respaldadas}
        totales={sello.afirmaciones_totales}
        slideActivo={slideActivo}
        onIrSlide={verSlide}
        campo={
          rechazo === null && enRojo && sinArreglar ? (
            <label className="barra-excepcion">
              ¿Por qué lo apruebas así? Queda registrado que se publicó sin arreglar.
              <input
                type="text"
                maxLength={400}
                placeholder="Ej.: lo revisé a mano y está bien"
                autoFocus
                value={excepcion}
                disabled={enviando}
                onChange={(e) => setExcepcion(e.currentTarget.value)}
              />
            </label>
          ) : undefined
        }
      >
        {rechazo === null ? (
          <>
            {/* Riesgo a la izquierda, ayuda en el medio y la acción principal a la derecha (arriba en el estudio). */}
            <button
              type="button"
              className="boton boton--peligro"
              disabled={trabajando}
              onClick={() => {
                setMotivos([]);
                setRechazo(RECHAZO_VACIO);
              }}
            >
              Rechazar {pieza}
            </button>
            {!informe?.reanudada && (
              <button
                type="button"
                className="boton boton--ayuda"
                aria-busy={consejo === "consultando"}
                title="Pedir una segunda opinión al asesor (Cloudflare); tarda hasta 2 minutos"
                disabled={trabajando || consejo === "confirmando"}
                onClick={() => setConsejo("confirmando")}
              >
                <span aria-hidden="true">💬</span>{" "}
                {consejo === "consultando" ? "Revisando…" : "Pedir opinión"}
              </button>
            )}
            {!informe?.reanudada && conFotos && (
              <button
                type="button"
                className="boton boton--ayuda"
                aria-busy={mirando}
                title="El crítico visual mira cada slide armado: recortes, texto que tapa la foto, fotos que desentonan"
                disabled={trabajando || consejo === "confirmando"}
                onClick={() => void revisarFotos()}
              >
                <span aria-hidden="true">👁</span> {mirando ? "Mirando…" : "Revisar fotos"}
              </button>
            )}
            {/* En verde, el único botón verde de la pantalla: cierra la pieza. En rojo, aprobar así es la salida
                secundaria: primero se abre, después pide el motivo. */}
            {enRojo && !sinArreglar ? (
              <button type="button" className="boton boton--sutil boton-sin-arreglar" disabled={trabajando} onClick={() => setSinArreglar(true)}>
                Aprobar sin arreglar…
              </button>
            ) : (
            <button
              type="button"
              className={enRojo ? "boton boton--secundaria boton-sin-arreglar" : "boton boton--decision boton--grande"}
              aria-busy={enviando}
              disabled={trabajando || !informe || (enRojo && excepcion.trim() === "")}
              onClick={() => void decidir(cuerpoDecision(estado, {}, comentario, enRojo ? excepcion : ""), onAprobada)}
            >
              {enviando ? "Enviando…" : enRojo ? "Aprobar sin arreglar" : aprobar}
            </button>
            )}
          </>
        ) : (
          <>
            <button
              type="button"
              className="boton boton--sutil"
              disabled={enviando}
              onClick={() => {
                setMotivos([]);
                setRechazo(null);
              }}
            >
              Volver
            </button>
            <button
              type="button"
              className="boton boton--peligro"
              aria-busy={enviando}
              disabled={enviando || rechazo.motivo.trim() === ""}
              onClick={() => void decidir(cuerpoRechazo(rechazo))}
            >
              {enviando ? "Enviando…" : "Confirmar rechazo"}
            </button>
          </>
        )}
      </BarraDecision>
      {mensaje && rechazo === null && (
        <AccesoFijo destino=".panel-aprobacion" tono={mensaje.listo ? "listo" : "falta"} texto={mensaje.titulo}
          boton={mensaje.listo ? "Decidir" : "Ver qué falta"} />
      )}
    </aside>
  );
}
