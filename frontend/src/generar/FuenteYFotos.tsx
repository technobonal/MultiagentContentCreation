/**
 * SD1f-3 · Paso «Fuente» unificado: elegir una fuente guardada, soltar o elegir archivos, y tus fotos.
 *
 * Una sola zona recibe todo (proximidad + el gesto más natural: soltar el archivo). PDF/TXT/MD se suben como fuente
 * y quedan elegidos; JPG/PNG van a «Tus fotos». Lo que no sirve se explica en la misma tarjeta. Toda la zona es
 * un botón para teclado y celular (en el celular no se arrastra: se toca y se elige).
 */
import { useEffect, useRef, useState } from "react";
import type { DragEvent } from "react";
import { MAX_FOTOS_PROPIAS, borrarFoto, pedirFotos, subirFoto } from "./api.ts";
import type { Foto, Fuente } from "./api.ts";
import {
  ACEPTA,
  alternarFoto,
  medidaFoto,
  repartir,
  textoRechazo,
} from "./soltarArchivos.ts";

const DESHACER_MS = 5000;

const KB = (b: number) =>
  b < 1024 * 1024
    ? `${Math.max(1, Math.round(b / 1024))} KB`
    : `${(b / 1048576).toFixed(1)} MB`;

interface Props {
  fuentes: Fuente[] | null;
  elegida: string;
  onElegir: (nombre: string) => void;
  onSubirFuente: (archivo: File) => Promise<string | null>; // null = salió bien; si no, el error
  ocupado: boolean;
  elegidas: string[]; // SD1f-5: tus fotos para este carrusel, en orden (la 1.ª va a la portada)
  onElegidas: (nombres: string[]) => void;
}

export function FuenteYFotos({
  fuentes,
  elegida,
  onElegir,
  onSubirFuente,
  ocupado,
  elegidas,
  onElegidas,
}: Props) {
  const [encima, setEncima] = useState(false);
  const [subiendo, setSubiendo] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [fotos, setFotos] = useState<Foto[]>([]);
  const archivo = useRef<HTMLInputElement>(null);
  const pendiente = useRef<{ foto: Foto; indice: number; elegidas: string[]; reloj: number } | null>(null);
  const [deshacible, setDeshacible] = useState<string | null>(null);

  // Al salir de la pantalla, la foto que esperaba «Deshacer» se borra igual.
  useEffect(
    () => () => {
      const p = pendiente.current;
      if (p) {
        window.clearTimeout(p.reloj);
        void borrarFoto(p.foto.nombre);
      }
    },
    [],
  );

  useEffect(() => {
    void pedirFotos().then((r) => {
      if (!r.ok) return;
      setFotos(r.datos);
      // Una foto recordada que ya no está no se manda (el servidor respondería 422).
      const existen = new Set(r.datos.map((f) => f.nombre));
      if (elegidas.some((n) => !existen.has(n)))
        onElegidas(elegidas.filter((n) => existen.has(n)));
    });
    // Solo al montar: las elegidas se depuran contra la lista que llega del servidor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  // SD1f-5 · Borrar sin diálogo: la foto se va al instante y «Deshacer» la trae durante DESHACER_MS (patrón
  // Gmail/Drive: un clic menos y sin el confirm nativo del navegador). El DELETE real sale al vencer el plazo.
  async function confirmarBorrado() {
    const p = pendiente.current;
    if (!p) return;
    pendiente.current = null;
    window.clearTimeout(p.reloj);
    setDeshacible(null);
    const r = await borrarFoto(p.foto.nombre);
    if (!r.ok) {
      setFotos((actuales) => [p.foto, ...actuales]);
      setAviso(`No se pudo borrar «${p.foto.nombre}»: ${r.error}`);
    }
  }

  function borrar(foto: Foto) {
    void confirmarBorrado(); // si había otra esperando, se borra ya
    const indice = fotos.findIndex((f) => f.nombre === foto.nombre);
    pendiente.current = { foto, indice, elegidas, reloj: window.setTimeout(() => void confirmarBorrado(), DESHACER_MS) };
    setFotos((actuales) => actuales.filter((f) => f.nombre !== foto.nombre));
    if (elegidas.includes(foto.nombre)) onElegidas(elegidas.filter((n) => n !== foto.nombre));
    setDeshacible(foto.nombre);
  }

  function deshacer() {
    const p = pendiente.current;
    if (!p) return;
    pendiente.current = null;
    window.clearTimeout(p.reloj);
    setDeshacible(null);
    setFotos((actuales) => [...actuales.slice(0, p.indice), p.foto, ...actuales.slice(p.indice)]);
    onElegidas(p.elegidas);
  }

  function alSoltar(e: DragEvent) {
    e.preventDefault();
    setEncima(false);
    if (!ocupado && subiendo === null)
      void recibir(Array.from(e.dataTransfer.files));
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
        {fuentes?.length === 0 && (
          <option value="">Todavía no hay fuentes: soltá una abajo</option>
        )}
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
            <strong>Soltalo acá</strong>
          ) : (
            <>
              <strong>Soltá tus archivos o tocá para elegir</strong>
              <span className="zona-ayuda">
                Fuente: PDF, TXT o MD · Fotos: JPG o PNG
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

      {/* Siempre visible (aunque esté vacío): si se oculta, nadie descubre que puede poner sus fotos en los slides. */}
      <div className="tus-fotos">
        <p className="tus-fotos-titulo">
          Tus fotos <span className="tus-fotos-cuenta">{fotos.length}</span>
          <span className="tus-fotos-nota">
            {fotos.length === 0
              ? "Todavía no subiste fotos. Soltá JPG o PNG en la zona de arriba y elegí cuáles van en los slides."
              : `Tocá las que van en este carrusel (hasta ${MAX_FOTOS_PROPIAS}): el número es el slide donde va cada una. Tocala otra vez para quitarla; × la borra (con Deshacer).`}
          </span>
        </p>
        {deshacible && (
          <p className="tus-fotos-deshacer" role="status">
            Borraste «{deshacible}».
            <button type="button" className="boton boton--sutil boton--chico" onClick={deshacer}>
              Deshacer
            </button>
          </p>
        )}
        {fotos.length > 0 && (
          <ul className="tus-fotos-lista">
            {fotos.map((f) => {
              const puesto = elegidas.indexOf(f.nombre) + 1;
              const lleno =
                puesto === 0 && elegidas.length >= MAX_FOTOS_PROPIAS;
              return (
                <li key={f.nombre}>
                  <button
                    type="button"
                    className={
                      puesto > 0
                        ? "tus-fotos-item tus-fotos-elegida"
                        : "tus-fotos-item"
                    }
                    aria-pressed={puesto > 0}
                    disabled={ocupado || lleno}
                    title={`${f.nombre} · ${medidaFoto(f.ancho, f.alto)}${lleno ? " · ya elegiste " + MAX_FOTOS_PROPIAS : ""}`}
                    aria-label={
                      puesto > 0
                        ? `${f.nombre}: va en el slide ${puesto}. Tocá para quitarla`
                        : `Usar ${f.nombre}`
                    }
                    onClick={() =>
                      onElegidas(
                        alternarFoto(elegidas, f.nombre, MAX_FOTOS_PROPIAS),
                      )
                    }
                  >
                    <img
                      src={`/api/fotos/${encodeURIComponent(f.nombre)}`}
                      alt=""
                      loading="lazy"
                    />
                    {puesto > 0 && (
                      <span className="tus-fotos-puesto" aria-hidden="true">
                        {puesto}
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    className="tus-fotos-borrar"
                    disabled={ocupado}
                    aria-label={`Borrar ${f.nombre} de tus fotos`}
                    title="Borrar de tus fotos"
                    onClick={() => borrar(f)}
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
