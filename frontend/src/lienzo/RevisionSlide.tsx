/**
 * RevisionSlide.tsx — Lo que se ve debajo de las miniaturas mientras la persona revisa un slide: cómo volver al
 * directo, los problemas que el revisor abrió ahí (abiertos y ya corregidos) y, cuando el run ya pidió la
 * aprobación, los demás motivos por los que el semáforo del servidor lo tiene en rojo.
 */
import { useEffect, useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { alertaVigente, camposEditables, claveCampo, esperaAprobacion, motivosSinHallazgo, pedirInforme, textoActual } from "./aprobacion.ts";
import type { Borradores, Informe } from "./aprobacion.ts";
import { cambiosDelSlide, cuerpoEdicion, esTopeReverificacion, pedirReverificacion } from "./reverificar.ts";
import { problemasDelSlide } from "./slideManual.ts";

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
  // Antes de pedir la aprobación el semáforo está a medias: marcaría en rojo lo que aún no se revisó.
  const pedir = estado.revision !== null ? estado.runId : null;

  useEffect(() => {
    setInforme(null);
    if (pedir === null) return;
    let cancelado = false;
    // En la grabación local no hay servidor: queda en null y se muestra solo lo del revisor.
    void pedirInforme(pedir).then((i) => {
      if (!cancelado) setInforme(i);
    });
    return () => {
      cancelado = true;
    };
  }, [pedir, estado.ultimoSeq]);

  const fila = informe?.slides.find((s) => s.slide === slide);
  const otros = informe ? motivosSinHallazgo(informe, slide) : [];
  // Alertas del asesor para este slide que siguen valiendo (caducan al reescribir el campo de su frase).
  const alertas = (estado.asesor?.alertas ?? []).filter(
    (a) => a.slide === slide && alertaVigente(informe ?? null, slide, a.frase),
  );

  // Re-verificación (A5): solo con servidor y mientras el run espera la decisión.
  const puedeReverificar = runId !== undefined && esperaAprobacion(estado);
  const campos = camposEditables(estado).filter((c) => c.slide === slide);
  const cambios = cambiosDelSlide(estado, borradores, slide);

  async function reverificar(cuerpo: Parameters<typeof pedirReverificacion>[1]) {
    if (runId === undefined) return;
    setReverificando(true);
    setMotivos([]);
    const r = await pedirReverificacion(runId, cuerpo);
    setReverificando(false);
    // Si salió bien, las verificaciones nuevas llegan por el SSE y el informe se recarga solo.
    if (r.ok) {
      setBorradores({});
    } else {
      setMotivos(r.motivos);
      if (esTopeReverificacion(r.motivos)) setTope(true);
    }
  }

  const sinProblemas = abiertos.length === 0 && otros.length === 0 && alertas.length === 0 && fila?.color !== "rojo";

  return (
    <section className="revision-slide" aria-label={`Revisión del slide ${slide}`}>
      {/* Cabecera de la tarjeta: qué slide y su color; volver al directo es la acción sutil. */}
      <header className="revision-slide-cabecera">
        <strong>Revisión · Slide {slide}</strong>
        {fila && <span className={`revision-chip revision-chip-${fila.color}`}>{fila.color}</span>}
        <button type="button" className="revision-volver" onClick={onVolver}>
          Volver al directo
        </button>
        <button
          type="button"
          className="revision-plegar"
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
                <strong>
                  Problema abierto ({h.gravedad}): {h.evidencia}
                </strong>
                <span>{h.explicacion}</span>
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
            {campos.map((c) => (
              <label key={claveCampo(c.slide, c.campo)} className="panel-aprobacion-campo">
                {c.campo}
                <textarea
                  rows={c.texto.length > 80 ? 3 : 1}
                  maxLength={400}
                  value={textoActual(borradores, c)}
                  disabled={reverificando}
                  onChange={(e) => {
                    const valor = e.currentTarget.value;
                    setBorradores((previos) => ({ ...previos, [claveCampo(c.slide, c.campo)]: valor }));
                  }}
                />
              </label>
            ))}
          </div>

          {/* ③ Acciones: cómo resolver. Verificar mi edición es la acción primaria. */}
          <div className="revision-zona revision-acciones">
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
                Ya no podés volver a verificar este slide en este run. Para cerrar: en la barra de abajo escribí el
                motivo y tocá <strong>«Aprobar sin visto bueno»</strong>, o <strong>«Rechazar»</strong>.
              </p>
            ) : (
              <div className="revision-reverificar-botones">
                {/* Sin cambios el botón primario no hace nada: se dice por qué en vez de dejarlo "muerto". */}
                {cambios === 0 && !reverificando && (
                  <p id={`ayuda-verificar-${slide}`} className="revision-ayuda">
                    Editá un texto arriba para verificarlo, o pedile al agente que lo corrija.
                  </p>
                )}
                <button
                  type="button"
                  className="boton-aprobar"
                  aria-describedby={cambios === 0 && !reverificando ? `ayuda-verificar-${slide}` : undefined}
                  disabled={reverificando || cambios === 0}
                  onClick={() => void reverificar(cuerpoEdicion(estado, borradores, slide))}
                >
                  {reverificando ? "Verificando…" : "Verificar mi edición"}
                </button>
                <button
                  type="button"
                  aria-describedby={`ayuda-agente-${slide}`}
                  disabled={reverificando}
                  onClick={() => void reverificar({ slide, modo: "agente" })}
                >
                  Corregir con el agente
                </button>
                {/* Qué pasa al tocarlo, antes de tocarlo. */}
                <p id={`ayuda-agente-${slide}`} className="revision-ayuda">
                  Con el agente, el redactor reescribe este slide y el revisor lo vuelve a verificar. El carrusel no se
                  cierra: después decidís en la barra de abajo.
                </p>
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
