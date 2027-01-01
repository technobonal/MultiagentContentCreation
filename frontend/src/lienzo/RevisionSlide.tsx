/**
 * RevisionSlide.tsx — Lo que se ve debajo de las miniaturas mientras la persona revisa un slide: cómo volver al
 * directo, los problemas que el revisor abrió ahí (abiertos y ya corregidos) y, cuando el run ya pidió la
 * aprobación, los demás motivos por los que el semáforo del servidor lo tiene en rojo.
 */
import { useEffect, useRef, useState } from "react";
import type { Arreglo, Estado } from "../timeline/types.ts";
import { alertaVigente, campoQueFalta, camposDelSlide, claveCampo, esperaAprobacion, motivosSinHallazgo, nombreDeCampoVisible, pedirInforme, textoActual } from "./aprobacion.ts";
import type { Borradores, Informe } from "./aprobacion.ts";
import {
  cambiosDelSlide, cuerpoEdicion, esTopeReverificacion, pedirReverificacion, resultadoRevision, textosDelSlide,
  titularResultado,
  soloDibujo,
} from "./reverificar.ts";
import type { Pendiente, ResultadoRevision } from "./reverificar.ts";

/** Cada cuánto se pregunta al servidor si terminó la re-verificación. */
const SONDEO_MS = 1500;
/** Con el resultado en verde la tarjeta se pliega sola tras este tiempo (para leerlo) y deja a la vista la decisión. */
const PLEGAR_VERDE_MS = 4000;
import { problemasDelSlide } from "./slideManual.ts";
import { esPoster, nombrePieza, nombreUnidad } from "./fase.ts";
import { motivoClaro } from "./mensajeDecision.ts";

/** Escalera, tanda 2: cómo se arregló el slide, en palabras de la persona. */
export const COMO_SE_ARREGLO: Record<Arreglo, string> = {
  agente: "El agente reescribió este slide.",
  agente_estricto: "El agente reescribió este slide diciendo solo lo que dice la fuente.",
  quito_frase: "Se quitó una frase que la fuente no respalda.",
  frase_fuente: "Se puso una frase copiada tal cual de la fuente.",
  frase_traducida: "Se puso una frase de la fuente, traducida.",
};

const EJEMPLOS: Readonly<Record<string, string>> = { cuando: "Ej.: Jueves 12 de marzo, 18:00", donde: "Ej.: Auditorio Central" };

export function RevisionSlide({
  estado,
  slide,
  onVolver,
  runId,
}: {
  estado: Estado;
  slide: number;
  onVolver: () => void;
  // Solo en modo Servidor: con un runId se puede volver a verificar el slide (A5).
  runId?: string;
}) {
  const { abiertos, corregidos } = problemasDelSlide(estado, slide);
  const [informe, setInforme] = useState<Informe | null>(null);
  const [borradores, setBorradores] = useState<Borradores>({});
  const [reverificando, setReverificando] = useState(false);
  const [motivos, setMotivos] = useState<readonly string[]>([]);
  // Se agotaron las re-verificaciones del run: ya no tiene sentido ofrecer los botones; se guía a decidir.
  const [tope, setTope] = useState(false);
  // Plegada: queda solo la cabecera (qué slide y su color) para mirar el lienzo sin la tarjeta en medio.
  const [plegada, setPlegada] = useState(false);
  // Re-verificación pedida y aún sin terminar; al terminar queda su resultado a la vista hasta que se cierre.
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  const [resultado, setResultado] = useState<ResultadoRevision | null>(null);
  const [segundos, setSegundos] = useState(0);
  const estadoRef = useRef(estado);
  estadoRef.current = estado;
  // Antes de pedir la aprobación el semáforo está a medias: marcaría en rojo lo que aún no se revisó.
  const pedir = estado.revision !== null ? estado.runId : null;

  // Otro run (o antes de pedir la aprobación): el informe anterior no vale.
  useEffect(() => {
    setInforme(null);
  }, [pedir]);

  // Cada evento nuevo vuelve a pedir el semáforo SIN borrar el que se ve: si no, la lista de problemas desaparecía y
  // volvía con cada evento, y la tarjeta (y la de «Decidir» debajo) titilaba.
  useEffect(() => {
    if (pedir === null) return;
    let cancelado = false;
    // En la grabación local no hay servidor: queda en null y se muestra solo lo del revisor.
    void pedirInforme(pedir).then((i) => {
      if (!cancelado && i) setInforme(i);
    });
    return () => {
      cancelado = true;
    };
  }, [pedir, estado.ultimoSeq]);

  // Recién reanudado tras un reinicio: el servidor puede estar rearmando al agente; se pregunta unas veces más.
  const reintentosReanudada = useRef(0);
  useEffect(() => {
    if (pedir === null || !informe?.reanudada || reintentosReanudada.current >= 8) return;
    const id = window.setTimeout(() => {
      reintentosReanudada.current += 1;
      void pedirInforme(pedir).then((i) => i && setInforme(i));
    }, 2500);
    return () => window.clearTimeout(id);
  }, [pedir, informe]);

  // Resultado en verde: no queda nada que arreglar acá; se pliega para que «Decidir el carrusel» vuelva a la vista.
  useEffect(() => {
    if (!resultado?.verde) return;
    const id = window.setTimeout(() => setPlegada(true), PLEGAR_VERDE_MS);
    return () => window.clearTimeout(id);
  }, [resultado]);

  // Otro slide: el resultado anterior no le corresponde.
  useEffect(() => {
    setResultado(null);
  }, [slide]);

  // Mientras hay una re-verificación pendiente se sondea el semáforo hasta que el servidor dice que terminó.
  useEffect(() => {
    if (pendiente === null || runId === undefined) return;
    let cancelado = false;
    const inicio = Date.now();
    const id = window.setInterval(() => {
      setSegundos(Math.round((Date.now() - inicio) / 1000));
      void pedirInforme(runId).then((i) => {
        if (cancelado || i === null || i.reverificando) return;
        cancelado = true;
        window.clearInterval(id);
        setInforme(i);
        setResultado(resultadoRevision(pendiente, estadoRef.current, i));
        setPendiente(null);
      });
    }, SONDEO_MS);
    return () => {
      cancelado = true;
      window.clearInterval(id);
    };
  }, [pendiente, runId]);

  const fila = informe?.slides.find((s) => s.slide === slide);
  const otros = informe ? motivosSinHallazgo(informe, slide) : [];
  // Alertas del asesor para este slide que siguen valiendo (caducan al reescribir el campo de su frase).
  const alertas = (estado.asesor?.alertas ?? []).filter(
    (a) => a.slide === slide && alertaVigente(informe ?? null, slide, a.frase),
  );

  // Re-verificación (A5): solo con servidor y mientras el run espera la decisión.
  const dibujo = soloDibujo(informe, slide);
  const puedeReverificar = runId !== undefined && esperaAprobacion(estado) && !informe?.reanudada;
  const campos = camposDelSlide(estado, slide);
  const faltan = campos.some((c) => c.texto === "");
  const poster = esPoster(estado);
  const cambios = cambiosDelSlide(estado, borradores, slide);

  async function reverificar(cuerpo: Parameters<typeof pedirReverificacion>[1]) {
    if (runId === undefined) return;
    setReverificando(true);
    setMotivos([]);
    setResultado(null);
    const antes = textosDelSlide(estado, slide);
    const r = await pedirReverificacion(runId, cuerpo);
    setReverificando(false);
    // Salió bien: los eventos llegan por el SSE; la tarjeta espera a que el servidor termine para dar el resultado.
    if (r.ok) {
      setBorradores({});
      setSegundos(0);
      setPendiente({ slide, modo: cuerpo.modo, antes });
    } else {
      setMotivos(r.motivos);
      if (esTopeReverificacion(r.motivos)) setTope(true);
    }
  }

  const ocupado = reverificando || pendiente !== null;
  const arreglo = estado.arreglos?.[slide];
  const sinProblemas = abiertos.length === 0 && otros.length === 0 && alertas.length === 0 && fila?.color !== "rojo";

  return (
    <section className="revision-slide" aria-label={`Revisión del slide ${slide}`}>
      {/* Cabecera de la tarjeta: qué slide y su color; volver al directo es la acción sutil. */}
      <header className="revision-slide-cabecera">
        <strong>Revisión · {nombreUnidad(estado)} {slide}</strong>
        {fila && <span className={`revision-chip revision-chip-${fila.color}`}>{fila.color}</span>}
        <button type="button" className="boton boton--sutil boton--chico revision-volver" onClick={onVolver}>
          Volver al directo
        </button>
        <button
          type="button"
          className="boton boton--sutil boton--chico revision-plegar"
          aria-expanded={!plegada}
          aria-label={plegada ? "Abrir la revisión" : "Plegar la revisión"}
          title={plegada ? "Abrir" : "Plegar"}
          onClick={() => setPlegada((p) => !p)}
        >
          <span aria-hidden="true">{plegada ? "▾" : "▴"}</span>
        </button>
      </header>
      {!plegada && (
        <>
      {arreglo && (
        <p className="revision-arreglo" role="status">
          <span aria-hidden="true">🛠</span> {COMO_SE_ARREGLO[arreglo]}
        </p>
      )}

      {/* ① Problemas: por qué está en rojo (alertas del asesor + hallazgos del revisor). Plegados: el botón ya dice
          cuántos hay abiertos (en rojo) y corregidos; la lista se abre solo si la persona quiere el detalle. */}
      {sinProblemas ? (
        <div className="revision-zona">
          <h3 className="revision-zona-titulo">Problemas</h3>
          <p className="revision-zona-vacia">Sin problemas abiertos en este slide. Eso no es una aprobación.</p>
        </div>
      ) : (
        <details className="revision-zona revision-desplegable">
          <summary>
            <span className="revision-zona-titulo">Problemas</span>
            {abiertos.length + otros.length + alertas.length > 0 && (
              <span className="revision-cuenta revision-cuenta-abiertos">
                {abiertos.length + otros.length + alertas.length} abierto
                {abiertos.length + otros.length + alertas.length === 1 ? "" : "s"}
              </span>
            )}
            {corregidos.length > 0 && (
              <span className="revision-cuenta">
                {corregidos.length} corregido{corregidos.length === 1 ? "" : "s"}
              </span>
            )}
            <span className="revision-flecha" aria-hidden="true">
              ▾
            </span>
          </summary>
          <ul className="revision-problemas">
            {alertas.map((a, i) => (
              <li key={`asesor-${i}`} className="revision-problema revision-asesor">
                <strong>El asesor marcó: «{a.frase}»</strong>
                <span>{a.explicacion}</span>
                <span className="revision-asesor-sugerencia">Sugerencia: {a.sugerencia}</span>
              </li>
            ))}
            {abiertos.map((h) => (
              <li key={h.hallazgo_id} className="revision-problema">
                {campoQueFalta(h.evidencia) ? (
                  <>
                    <strong>{motivoClaro(h.evidencia)}</strong>
                    <span>Escríbelo tú en «Campos».</span>
                  </>
                ) : (
                  <>
                    <strong>
                      Problema abierto ({h.gravedad}): {h.evidencia}
                    </strong>
                    <span>{h.explicacion}</span>
                  </>
                )}
              </li>
            ))}
            {otros.map((m) => (
              <li key={m} className="revision-problema">
                <span>{m}</span>
              </li>
            ))}
            {corregidos.map((h) => (
              <li key={h.hallazgo_id} className="revision-problema revision-corregido">
                <strong>Ya corregido: {h.evidencia}</strong>
                <span>{h.explicacion}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {puedeReverificar && (
        <>
          {/* ② Campos: qué se puede tocar. */}
          <div className="revision-zona">
            <h3 className="revision-zona-titulo">Campos</h3>
            {faltan && (
              <p className="revision-ayuda" style={{ marginBottom: 10 }}>
                Tu documento no trae estos datos: escríbelos tú. Si no anuncias un evento, crea otro póster de tipo «Mensaje central».
              </p>
            )}
            {campos.map((c) => (
              <label key={claveCampo(c.slide, c.campo)} className="panel-aprobacion-campo">
                {nombreDeCampoVisible(c.campo)}
                <textarea
                  rows={c.texto.length > 80 ? 3 : 1}
                  maxLength={400}
                  placeholder={c.texto === "" ? EJEMPLOS[c.campo] : undefined}
                  value={textoActual(borradores, c)}
                  disabled={ocupado}
                  onChange={(e) => {
                    const valor = e.currentTarget.value;
                    setBorradores((previos) => ({ ...previos, [claveCampo(c.slide, c.campo)]: valor }));
                  }}
                />
              </label>
            ))}
          </div>

          {/* ③ Arreglar ESTE slide. Color acento en línea, nunca el relleno de «Aprobar carrusel»: son decisiones distintas. */}
          <div className="revision-zona revision-acciones">
            <h3 className="revision-zona-titulo">Arreglar este slide</h3>
            {pendiente !== null && (
              <p className="revision-trabajando" role="status">
                {pendiente.modo === "agente"
                  ? "El redactor reescribe este slide y el revisor lo vuelve a verificar"
                  : "El revisor está verificando tu edición"}
                … {segundos} s. Puede tardar hasta un minuto.
              </p>
            )}
            {resultado !== null && (
              <div
                className={`revision-resultado ${resultado.verde ? "revision-resultado-verde" : "revision-resultado-rojo"}`}
                role="status"
              >
                <strong>{titularResultado(resultado)}</strong>
                {resultado.cambios.length > 0 && (
                  <ul className="revision-resultado-cambios">
                    {resultado.cambios.map((c) => (
                      <li key={c.campo}>
                        <span className="revision-resultado-campo">{nombreDeCampoVisible(c.campo)}</span>
                        <del>{c.antes}</del>
                        <ins>{c.despues}</ins>
                      </li>
                    ))}
                  </ul>
                )}
                {!resultado.verde && (
                  <>
                    {resultado.motivos.length > 0 && (
                      <ul className="revision-resultado-motivos">
                        {resultado.motivos.map((m) => (
                          <li key={m}>{m}</li>
                        ))}
                      </ul>
                    )}
                    <p className="revision-ayuda">
                      Puedes editar el texto arriba y tocar «Verificar mi cambio», o decidir el {nombrePieza(estado)} abajo
                      («Aprobar {nombrePieza(estado)} igual» con un motivo, o «Rechazar {nombrePieza(estado)}»).
                    </p>
                  </>
                )}
                <button
                  type="button"
                  className="boton boton--sutil boton--chico revision-resultado-cerrar"
                  onClick={() => setResultado(null)}
                >
                  Cerrar resultado
                </button>
              </div>
            )}
            {motivos.length > 0 && (
              <ul role="alert" className="panel-aprobacion-errores">
                {motivos.map((m) => (
                  <li key={m}>{m}</li>
                ))}
              </ul>
            )}
            {tope ? (
              // Sin re-verificaciones no hay salida por acá: se guía a decidir el carrusel en la barra de abajo.
              <p className="revision-tope" role="status">
                Ya no puedes volver a verificar este slide en esta pieza. Para cerrar: en la barra de abajo escribe el
                motivo y toca <strong>«Aprobar {nombrePieza(estado)} igual»</strong>, o <strong>«Rechazar {nombrePieza(estado)}»</strong>.
              </p>
            ) : (
              <div className="revision-reverificar-botones">
                {/* Sin cambios el botón primario no hace nada: se dice por qué en vez de dejarlo "muerto". */}
                {cambios === 0 && !ocupado && !dibujo && (
                  <p id={`ayuda-verificar-${slide}`} className="revision-ayuda">
                    {poster ? "Edita un texto arriba y toca «Verificar mi cambio»." : "Edita un texto arriba para verificarlo, o pídele al agente que lo corrija."}
                  </p>
                )}
                <button
                  type="button"
                  // Con un cambio escrito, verificarlo es LA acción del slide: pasa a relleno violeta.
                  className={`boton ${cambios > 0 ? "boton--principal" : "boton--secundaria"}`}
                  aria-busy={pendiente?.modo === "edicion"}
                  aria-describedby={cambios === 0 && !ocupado && !dibujo ? `ayuda-verificar-${slide}` : undefined}
                  disabled={ocupado || cambios === 0}
                  onClick={() => void reverificar(cuerpoEdicion(estado, borradores, slide))}
                >
                  {pendiente?.modo === "edicion" ? "Verificando…" : "✎ Verificar mi cambio"}
                </button>
                {dibujo ? (
                  <p className="revision-ayuda">
                    El texto está verificado: lo que falla es cómo quedó dibujado, y eso el agente no lo cambia. Acorta el
                    texto de ese campo y toca «Verificar mi cambio».
                  </p>
                ) : poster ? null : (
                  <>
                    <button
                      type="button"
                      className="boton boton--secundaria"
                      aria-busy={pendiente?.modo === "agente"}
                      aria-describedby={`ayuda-agente-${slide}`}
                      disabled={ocupado}
                      onClick={() => void reverificar({ slide, modo: "agente" })}
                    >
                      {pendiente?.modo === "agente" ? "El agente está trabajando…" : "✨ Que lo corrija el agente"}
                    </button>
                    {/* Qué pasa al tocarlo, antes de tocarlo. */}
                    <p id={`ayuda-agente-${slide}`} className="revision-ayuda">
                      Con el agente, el redactor reescribe este slide y el revisor lo vuelve a verificar. El carrusel no se
                      cierra: después decides en la barra de abajo.
                    </p>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
        </>
      )}
    </section>
  );
}
