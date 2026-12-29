/**
 * SD1f-4 · Crédito de la fuente plegable: una línea («Crédito: autor · licencia ✎ Editar») y, al abrir, el autor
 * y la licencia (lista con las comunes + «Otra…»). Si falta algo arranca abierto: lo que bloquea ▶ no se esconde.
 */
import { useState } from "react";
import { autoresUsados } from "./autores.ts";
import { creditoValido, LICENCIAS, OTRA, opcionLicencia, resumenCredito } from "./credito.ts";

interface Props {
  // PO1-c3: dónde se ve el crédito («el último slide» del carrusel, «el pie del póster»).
  donde?: string;
  atribucion: string;
  licencia: string;
  /** E4 · Nombre de su marca: se ofrece con un toque, nunca se pone solo (el documento puede ser de otra persona). */
  marca?: string;
  onCambiar: (parcial: { atribucion?: string; licencia?: string }) => void;
}

export function Credito({ donde = "el último slide", atribucion, licencia, marca = "", onCambiar }: Props) {
  const valido = creditoValido(atribucion, licencia);
  const [abierto, setAbierto] = useState(!valido);
  // «Otra…» elegida a mano aunque el texto todavía coincida con una de la lista (o esté vacío).
  const [otraManual, setOtraManual] = useState(false);
  const opcion = otraManual ? OTRA : opcionLicencia(licencia);
  const mostrar = abierto || !valido;

  if (!mostrar) {
    return (
      <div className="credito-resumen">
        <span className="credito-texto">
          <span className="credito-rotulo">Crédito</span> {resumenCredito(atribucion, licencia)}
          <span className="credito-ayuda">Va en {donde}</span>
        </span>
        <button
          type="button"
          className="boton boton--sutil boton--chico"
          aria-expanded={false}
          aria-controls="credito-campos"
          onClick={() => setAbierto(true)}
        >
          <span aria-hidden="true">✎</span> Editar
        </button>
      </div>
    );
  }

  return (
    <div className="credito-abierto" id="credito-campos">
      <div className="fila-credito">
        <label>
          ¿Quién lo escribió? <span className="ayuda">(va en {donde})</span>
          <input value={atribucion} list="autores-usados" placeholder="Una persona, una marca o una institución" onChange={(e) => onCambiar({ atribucion: e.currentTarget.value })} />
        </label>
        <label>
          Licencia
          <select
            value={opcion}
            onChange={(e) => {
              const v = e.currentTarget.value;
              setOtraManual(v === OTRA);
              onCambiar({ licencia: v === OTRA ? "" : v });
            }}
          >
            {LICENCIAS.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
            <option value={OTRA}>Otra…</option>
          </select>
        </label>
      </div>
      {marca.length > 1 && atribucion.trim() !== marca && (
        <button type="button" className="boton boton--secundaria boton--chico credito-listo" onClick={() => onCambiar({ atribucion: marca })}>
          Lo escribió mi marca: {marca}
        </button>
      )}
      <datalist id="autores-usados">{autoresUsados().map((a) => <option key={a} value={a} />)}</datalist>
      {opcion === OTRA && (
        <label className="credito-otra">
          ¿Cuál licencia?
          <input
            value={licencia}
            maxLength={120}
            placeholder="Por ejemplo: MIT, Apache 2.0, «con permiso del autor»"
            autoFocus={otraManual}
            onChange={(e) => onCambiar({ licencia: e.currentTarget.value })}
          />
        </label>
      )}
      <button
        type="button"
        className="boton boton--secundaria boton--chico credito-listo"
        disabled={!valido}
        aria-expanded={true}
        aria-controls="credito-campos"
        onClick={() => {
          setAbierto(false);
          setOtraManual(false);
        }}
      >
        Listo
      </button>
    </div>
  );
}
