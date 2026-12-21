/**
 * SD1f-6 · «Fotos del carrusel» con un CURSOR DE LLENADO (patrón de apps de fotolibros y galerías de producto).
 *
 * Siempre hay un hueco marcado («Siguiente»): el primero vacío, o el que tocaste. Tu biblioteca está siempre a la
 * vista debajo: tocar una foto la pone en el hueco marcado y el cursor salta al siguiente vacío (5 toques = 5
 * slides). Para CAMBIAR una, tocás su hueco y después la nueva. × en el hueco la quita. «Autocompletar» llena los
 * vacíos. Sin paneles que abrir y cerrar (antes eran 2-3 toques por foto y el panel quedaba lejos del hueco).
 *
 * También se arrastra (escritorio): un archivo o una foto de la biblioteca SOBRE un hueco la pone ahí, y un hueco
 * sobre otro las intercambia. Las miniaturas son de 320 px; una foto que no entra se achica antes de subirla y una
 * que el disco no entrega (OneDrive) avisa en vez de trabarse. Borrar de la biblioteca (🗑) tiene «Deshacer».
 */
import { textoFotos } from "../video/vencimiento.ts";
import { useEffect, useRef, useState } from "react";
import type { DragEvent, Dispatch, SetStateAction } from "react";
import { borrarFoto } from "./api.ts";
import type { Foto } from "./api.ts";
import { subirFotoAchicada } from "./achicarFoto.ts";
import { medidaFoto } from "./soltarArchivos.ts";
import type { FotosPorSlide, HuecoImagen } from "./tiraFotos.ts";
import {
  autocompletar,
  intercambiar,
  llenar,
  ponerEn,
  quitar,
  rotuloHueco,
  siguienteVacio,
  sinArchivo,
  slideDe,
  urlFoto,
} from "./tiraFotos.ts";

const DESHACER_MS = 5000;
const url = (nombre: string) => urlFoto(nombre, 320);
const ARRASTRE_SLIDE = "text/x-fidalia-slide";
const ARRASTRE_FOTO = "text/x-fidalia-foto";

interface Props {
  huecos: HuecoImagen[];
  porSlide: FotosPorSlide;
  onPorSlide: (p: FotosPorSlide) => void;
  fotos: Foto[];
  setFotos: Dispatch<SetStateAction<Foto[]>>;
  delPdf: boolean; // los huecos sin foto tuya los llena el PDF
  ocupado: boolean;
  poster?: boolean; // PF1: un solo hueco, «la foto del póster» (sin «Portada» ni «slide»)
}

export function FotosDelCarrusel({ huecos, porSlide, onPorSlide, fotos, setFotos, delPdf, ocupado, poster = false }: Props) {
  const rotuloDe = (h: HuecoImagen) => (poster ? "el póster" : rotuloHueco(h));
  const [elegido, setElegido] = useState<number | null>(null); // hueco que tocó la persona (null = el automático)
  const [aviso, setAviso] = useState<string | null>(null);
  const [subiendo, setSubiendo] = useState<string | null>(null); // «equipo.jpg (1 de 3)»
  const [sobre, setSobre] = useState<number | null>(null); // hueco bajo un arrastre
  const [deshacible, setDeshacible] = useState<string | null>(null);
  const entrada = useRef<HTMLInputElement>(null);
  const pendiente = useRef<{ foto: Foto; indice: number; porSlide: FotosPorSlide; reloj: number } | null>(null);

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

  // El cursor: el hueco que tocaste (si sigue existiendo) o el primero vacío. null = tira llena y nada tocado.
  const cursor = elegido !== null && huecos.some((h) => h.slide === elegido) ? elegido : siguienteVacio(porSlide, huecos);
  const huecoCursor = huecos.find((h) => h.slide === cursor);
  const vacio = delPdf ? "Del PDF" : "Sin foto";
  const sinUsar = fotos.filter((f) => slideDe(porSlide, f.nombre) === null).length;
  const hayVacios = siguienteVacio(porSlide, huecos) !== null;

  function tocarFotoDeBiblioteca(nombre: string) {
    if (cursor === null) return;
    const r = llenar(porSlide, huecos, cursor, nombre);
    onPorSlide(r.tira);
    setElegido(r.cursor);
  }

  async function subir(lista: readonly File[], hacia: number | null = cursor) {
    let tira = porSlide;
    let destino = hacia;
    const notas: string[] = [];
    const problemas: string[] = [];
    try {
      for (const [i, f] of lista.entries()) {
        const cual = lista.length > 1 ? `«${f.name}» (${i + 1} de ${lista.length})` : `«${f.name}»`;
        setSubiendo(cual);
        const { r, nota } = await subirFotoAchicada(f, () => setSubiendo(`${cual}: preparándola porque pesa mucho`));
        if (nota) notas.push(nota);
        if (!r.ok) {
          problemas.push(`«${f.name}» no se subió: ${r.error}`);
          continue;
        }
        setFotos((actuales) => [r.datos, ...actuales]);
        // Cada foto subida va al cursor y el cursor avanza: subir 3 de una vez llena 3 slides.
        if (destino !== null) {
          tira = ponerEn(tira, destino, r.datos.nombre);
          destino = siguienteVacio(tira, huecos, destino);
        }
      }
    } catch (exc) {
      // Pase lo que pase, la tira no queda trabada en «Subiendo…»: se avisa y se puede volver a intentar.
      problemas.push(`No se pudo subir la foto (${exc instanceof Error ? exc.message : "error inesperado"}). Probá de nuevo.`);
    } finally {
      setSubiendo(null);
    }
    onPorSlide(tira);
    setElegido(destino);
    setAviso(problemas.length + notas.length > 0 ? [...problemas, ...notas].join(" ") : null);
  }

  // Arrastrar y soltar sobre un hueco: archivos (se suben ahí), una foto de la biblioteca o la de otro hueco.
  function soltarEn(slide: number, e: DragEvent) {
    e.preventDefault();
    e.stopPropagation();
    setSobre(null);
    if (ocupado || subiendo) {
      setAviso("Esperá a que termine la subida en curso y volvé a soltarla.");
      return;
    }
    const archivos = Array.from(e.dataTransfer.files);
    if (archivos.length > 0) return void subir(archivos, slide);
    const foto = e.dataTransfer.getData(ARRASTRE_FOTO);
    if (foto) return onPorSlide(ponerEn(porSlide, slide, foto));
    const desde = Number(e.dataTransfer.getData(ARRASTRE_SLIDE));
    if (desde) onPorSlide(intercambiar(porSlide, desde, slide));
  }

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
    pendiente.current = { foto, indice, porSlide, reloj: window.setTimeout(() => void confirmarBorrado(), DESHACER_MS) };
    setFotos((actuales) => actuales.filter((f) => f.nombre !== foto.nombre));
    onPorSlide(sinArchivo(porSlide, foto.nombre));
    setDeshacible(foto.nombre);
  }

  function deshacer() {
    const p = pendiente.current;
    if (!p) return;
    pendiente.current = null;
    window.clearTimeout(p.reloj);
    setDeshacible(null);
    setFotos((actuales) => [...actuales.slice(0, p.indice), p.foto, ...actuales.slice(p.indice)]);
    onPorSlide(p.porSlide);
  }

  const ayuda = subiendo
    ? `Subiendo ${subiendo}…`
    : huecoCursor
      ? porSlide[huecoCursor.slide]
        ? `Tocá la nueva foto para ${rotuloDe(huecoCursor)}.`
        : `Tocá una foto para ${rotuloDe(huecoCursor)}.`
      : "Están todos los slides con foto. Tocá un slide para cambiar la suya.";

  return (
    <div
      className="fotos-carrusel"
      // Un archivo soltado al lado de un hueco (no encima) no debe hacer que el navegador lo abra y salga de acá.
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        setSobre(null);
      }}
      onDragEnd={() => setSobre(null)} // arrastre cancelado (Esc o fuera de la ventana): ningún hueco queda iluminado
    >
      <ol className="tira-huecos">
        {huecos.map((h) => {
          const nombre = porSlide[h.slide];
          const rotulo = poster ? "Foto" : rotuloHueco(h);
          const esCursor = cursor === h.slide;
          return (
            <li
              key={h.slide}
              className="tira-hueco"
              onDragOver={(e) => {
                e.preventDefault();
                setSobre(h.slide);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSobre(null);
              }}
              onDrop={(e) => soltarEn(h.slide, e)}
            >
              <button
                type="button"
                className={[
                  "tira-marco",
                  nombre ? "tira-con-foto" : delPdf ? "tira-pdf" : "tira-vacia",
                  esCursor ? "tira-cursor" : "",
                  sobre === h.slide ? "tira-sobre" : "",
                ].join(" ")}
                aria-current={esCursor ? "step" : undefined}
                aria-label={`${rotulo}: ${nombre ?? vacio}.${esCursor ? " Elegido: tocá una foto de abajo." : " Tocá para elegirlo."}`}
                disabled={ocupado}
                draggable={Boolean(nombre)}
                onDragStart={(e) => e.dataTransfer.setData(ARRASTRE_SLIDE, String(h.slide))}
                onClick={() => setElegido(h.slide)}
              >
                {nombre ? (
                  <img src={url(nombre)} alt="" />
                ) : (
                  <span className="tira-mas" aria-hidden="true">
                    +
                  </span>
                )}
              </button>
              {nombre && (
                <button
                  type="button"
                  className="tira-quitar"
                  aria-label={`Quitar la foto de ${rotulo}`}
                  title="Quitar de este slide"
                  disabled={ocupado}
                  onClick={() => {
                    onPorSlide(quitar(porSlide, h.slide));
                    setElegido(h.slide); // el cursor queda ahí: lo natural es poner otra
                  }}
                >
                  ×
                </button>
              )}
              <span className="tira-rotulo">{rotulo}</span>
              <span className={esCursor ? "tira-origen tira-origen-cursor" : "tira-origen"}>
                {esCursor ? "▲ Elegido" : nombre ? "Tuya" : vacio}
              </span>
            </li>
          );
        })}
      </ol>

      <div className="biblioteca">
        <div className="biblioteca-cabecera">
          <p className="biblioteca-ayuda" aria-live="polite">
            {ayuda}
          </p>
          {hayVacios && sinUsar > 0 && (
            <button
              type="button"
              className="boton boton--sutil boton--chico"
              disabled={ocupado || subiendo !== null}
              title="Pone tus fotos sin usar en los slides vacíos, en orden"
              onClick={() => {
                const tira = autocompletar(porSlide, huecos, fotos.map((f) => f.nombre));
                onPorSlide(tira);
                setElegido(null);
              }}
            >
              ✦ Autocompletar
            </button>
          )}
        </div>
        {textoFotos(fotos) && <p className="zona-ayuda zona-vence">{textoFotos(fotos)}</p>}
        <ul className="biblioteca-grilla">
          <li>
            <button
              type="button"
              className="biblioteca-subir"
              disabled={ocupado || subiendo !== null}
              onClick={() => entrada.current?.click()}
            >
              <span aria-hidden="true">{subiendo ? "…" : "⤒"}</span>
              {subiendo ? "Subiendo" : "Subir"}
            </button>
          </li>
          {fotos.map((f) => {
            const en = slideDe(porSlide, f.nombre);
            const enCursor = en !== null && en === cursor;
            return (
              <li key={f.nombre} className="biblioteca-item">
                <button
                  type="button"
                  className={[
                    "biblioteca-foto",
                    en !== null ? "biblioteca-usada" : "",
                    enCursor ? "biblioteca-en-cursor" : "",
                  ].join(" ")}
                  aria-pressed={en !== null}
                  disabled={ocupado || cursor === null}
                  draggable
                  onDragStart={(e) => e.dataTransfer.setData(ARRASTRE_FOTO, f.nombre)}
                  title={`${f.nombre} · ${medidaFoto(f.ancho, f.alto)}`}
                  aria-label={
                    enCursor
                      ? `${f.nombre}, la de este slide: tocá para quitarla`
                      : en !== null
                        ? `${f.nombre}, ahora en el slide ${en}: moverla al elegido`
                        : `Poner ${f.nombre} en el slide elegido`
                  }
                  onClick={() => tocarFotoDeBiblioteca(f.nombre)}
                >
                  <img src={url(f.nombre)} alt="" loading="lazy" />
                  {en !== null && (
                    <span className="biblioteca-numero" aria-hidden="true">
                      {en}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  className="biblioteca-borrar"
                  aria-label={`Borrar ${f.nombre} de tus fotos`}
                  title="Borrar de tus fotos"
                  disabled={ocupado}
                  onClick={() => borrar(f)}
                >
                  🗑
                </button>
              </li>
            );
          })}
        </ul>
        {fotos.length === 0 && !subiendo && (
          <p className="biblioteca-vacia">{poster ? "Todavía no subiste fotos: tocá «Subir» o arrastrá una sobre el hueco." : "Todavía no subiste fotos: tocá «Subir» o arrastralas sobre un slide."}</p>
        )}
      </div>

      {deshacible && (
        <p className="tus-fotos-deshacer" role="status">
          Borraste «{deshacible}».
          <button type="button" className="boton boton--sutil boton--chico" onClick={deshacer}>
            Deshacer
          </button>
        </p>
      )}
      {aviso && (
        <p className="zona-aviso" role="alert">
          {aviso}
        </p>
      )}
      <input
        ref={entrada}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        multiple
        hidden
        onChange={(e) => {
          const lista = Array.from(e.currentTarget.files ?? []);
          e.currentTarget.value = "";
          if (lista.length > 0) void subir(lista);
        }}
      />
    </div>
  );
}
