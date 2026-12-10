/**
 * SD1f-3 · Paso «Fuente» unificado: elegir una fuente guardada, soltar o elegir archivos, y tus fotos.
 *
 * Una sola zona recibe todo (proximidad + el gesto más natural: soltar el archivo). PDF/TXT/MD se suben como fuente
 * y quedan elegidos; JPG/PNG van a «Tus fotos». Lo que no sirve se explica en la misma tarjeta. Toda la zona es
 * un botón para teclado y celular (en el celular no se arrastra: se toca y se elige).
 */
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { pedirFotos, subirFoto } from "./api.ts";
import type { Foto, Fuente } from "./api.ts";
import { ACEPTA, medidaFoto, repartir, textoRechazo } from "./soltarArchivos.ts";

const KB = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

interface Props {
  fuentes: Fuente[] | null;
  elegida: string;
  onElegir: (nombre: string) => void;
  onSubirFuente: (archivo: File) => Promise<string | null>; // null = salió bien; si no, el error
  ocupado: boolean;
}

export function FuenteYFotos({ fuentes, elegida, onElegir, onSubirFuente, ocupado }: Props) {
  const [encima, setEncima] = useState(false);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const archivo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void pedirFotos().then((r) => r.ok && setFotos(r.datos));
  }, []);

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
      const r = await subirFoto(f);
      if (r.ok) setFotos((actuales) => [r.datos, ...actuales]);
      else problemas.push(`«${f.name}»: ${r.error}`);
    }
    setSubiendo(null);
    setAviso(problemas.length > 0 ? problemas.join(" ") : null);
  }

  function alSoltar(e: DragEvent) {
    e.preventDefault();
    setEncima(false);
    if (!ocupado && subiendo === null) void recibir(Array.from(e.dataTransfer.files));
  }

  const bloqueado = ocupado || subiendo !== null;

  return (
    <div className="fuente-unificada">
      <select
        id="nuevo-fuente"
        className="fuente-select"
        value={elegida}
        disabled={fuentes === null || fuentes.length === 0}
        onChange={(e) => onElegir(e.currentTarget.value)}
      >
        {fuentes === null && <option>Cargando…</option>}
        {fuentes?.length === 0 && <option value="">Todavía no hay fuentes: soltá una abajo</option>}
        {fuentes?.map((f) => (
          <option key={f.nombre} value={f.nombre}>
            {f.nombre} · {f.tipo.toUpperCase()} · {KB(f.bytes)}
          </option>
        ))}
      </select>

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
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setEncima(false);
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
            <strong>Soltalo acá</strong>
          ) : (
            <>
              <strong>Soltá tus archivos o tocá para elegir</strong>
              <span className="zona-ayuda">Fuente: PDF, TXT o MD · Fotos: JPG o PNG</span>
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

      {fotos.length > 0 && (
        <div className="tus-fotos">
          <p className="tus-fotos-titulo">
            Tus fotos <span className="tus-fotos-cuenta">{fotos.length}</span>
            <span className="tus-fotos-nota">Quedan guardadas para tus carruseles; pronto los agentes las ubican en los slides.</span>
          </p>
          <ul className="tus-fotos-lista">
            {fotos.map((f) => (
              <li key={f.nombre} title={`${f.nombre} · ${medidaFoto(f.ancho, f.alto)}`}>
                <img src={`/api/fotos/${encodeURIComponent(f.nombre)}`} alt={f.nombre} loading="lazy" />
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
