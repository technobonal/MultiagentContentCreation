/**
 * SD1f-3 · Paso «Fuente» unificado: elegir una fuente guardada, o soltar / elegir archivos.
 *
 * Una sola zona recibe todo (proximidad + el gesto más natural: soltar el archivo). PDF/TXT/MD se suben como fuente
 * y quedan elegidos; JPG/PNG se suben como fotos tuyas y van a la tira «Fotos del carrusel» (SD1f-6). Lo que no
 * sirve se explica en la misma tarjeta. Toda la zona es un botón para teclado y celular.
 */
import { useRef, useState } from "react";
import type { DragEvent } from "react";
import { subirFotoAchicada } from "./achicarFoto.ts";
import type { Foto, Fuente } from "./api.ts";
import { textoSubida } from "../video/vencimiento.ts";
import { ACEPTA, repartir, textoRechazo } from "./soltarArchivos.ts";

const KB = (b: number) =>
  b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`;

interface Props {
  fuentes: Fuente[] | null;
  elegida: string;
  onElegir: (nombre: string) => void;
  onSubirFuente: (archivo: File) => Promise<string | null>; // null = salió bien; si no, el error
  onFotoSubida: (foto: Foto) => void; // SD1f-6: la foto nueva va a la tira
  ocupado: boolean;
}

export function FuenteYFotos({ fuentes, elegida, onElegir, onSubirFuente, onFotoSubida, ocupado }: Props) {
  const [encima, setEncima] = useState(false);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const archivo = useRef<HTMLInputElement>(null);

  async function recibir(lista: readonly File[]) {
    const { fuentes: deFuente, fotos: deFoto, rechazados } = repartir(lista);
    const problemas: string[] = [];
    const rechazo = textoRechazo(rechazados);
    if (rechazo) problemas.push(rechazo);
    // Una fuente por carrusel: si sueltan varias se suben todas y queda elegida la primera.
    for (const f of deFuente) {
      setSubiendo(f.name);
      const error = await onSubirFuente(f);
      if (error) problemas.push(`«${f.name}»: ${error}`);
    }
    for (const f of deFoto) {
      setSubiendo(f.name);
      const { r, nota } = await subirFotoAchicada(f); // SD1f-6: la que no entra se achica antes, con aviso
      if (nota) problemas.push(nota);
      if (r.ok) onFotoSubida(r.datos);
      else problemas.push(`«${f.name}»: ${r.error}`);
    }
    setSubiendo(null);
    setAviso(problemas.length > 0 ? problemas.join(" ") : null);
  }

  function alSoltar(e: DragEvent) {
    e.preventDefault();
    setEncima(false);
    if (!ocupado && subiendo === null)
      void recibir(Array.from(e.dataTransfer.files));
  }

  const vence = textoSubida(fuentes?.find((f) => f.nombre === elegida)?.vence);
  const bloqueado = ocupado || subiendo !== null;

  return (
    <div className="fuente-unificada">
      {/* Sin documentos no hay nada que elegir: queda solo la zona para subir. */}
      {fuentes?.length !== 0 && (
      <select
        id="nuevo-fuente"
        className="fuente-select"
        value={elegida}
        disabled={fuentes === null}
        onChange={(e) => onElegir(e.currentTarget.value)}
      >
        {fuentes === null && <option>Cargando…</option>}
        {fuentes?.map((f) => (
          <option key={f.nombre} value={f.nombre}>
            {f.nombre} · {f.tipo.toUpperCase()} · {KB(f.bytes)}
          </option>
        ))}
      </select>
      )}
      {vence && <p className="zona-ayuda zona-vence">{vence}</p>}

      <button
        type="button"
        className={encima ? "zona-soltar zona-encima" : "zona-soltar"}
        disabled={bloqueado}
        onClick={() => archivo.current?.click()}
        onDragEnter={(e) => {
          e.preventDefault();
          setEncima(true);
        }}
        onDragOver={(e) => e.preventDefault()}
        onDragLeave={(e) => {
          // Solo al salir de la zona (no al pasar por encima de sus hijos).
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            setEncima(false);
        }}
        onDrop={alSoltar}
      >
        <span className="zona-icono" aria-hidden="true">
          ⤒
        </span>
        <span className="zona-texto">
          {subiendo ? (
            <>Subiendo «{subiendo}»…</>
          ) : encima ? (
            <strong>Suéltalo aquí</strong>
          ) : (
            <>
              <strong>{fuentes?.length === 0 ? "Sube tu primer documento" : "Suelta tus archivos o toca para elegir"}</strong>
              <span className="zona-ayuda">
                Documento: PDF, TXT o MD · Fotos: JPG o PNG
              </span>
            </>
          )}
        </span>
      </button>
      <input
        ref={archivo}
        type="file"
        accept={ACEPTA}
        multiple
        hidden
        onChange={(e) => {
          const lista = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = ""; // permite volver a elegir el mismo archivo
          if (lista.length > 0) void recibir(lista);
        }}
      />
      {aviso && (
        <p className="zona-aviso" role="alert">
          {aviso}
        </p>
      )}
    </div>
  );
}
