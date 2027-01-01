/**
 * AvisoVencimientos.tsx — SD2 · En la pantalla de inicio, los videos que se borran esta semana, cada uno con su
 * descarga a un toque. Sin videos por vencer no aparece.
 */
import { useEffect, useState } from "react";
import { nombreFuente } from "../generar/misCarruseles.ts";
import { cuantoFalta, fechaLarga, pedirPorVencer, type VideoPorVencer } from "./vencimiento.ts";

const PRIMEROS = 3;

export function AvisoVencimientos() {
  const [videos, setVideos] = useState<VideoPorVencer[]>([]);
  const [todos, setTodos] = useState(false);
  useEffect(() => {
    let vigente = true;
    void pedirPorVencer().then((v) => vigente && setVideos(v));
    return () => {
      vigente = false;
    };
  }, []);
  if (videos.length === 0) return null;
  return <ListaVencimientos videos={videos} todos={todos} verTodos={() => setTodos(true)} />;
}

export function ListaVencimientos({ videos, todos, verTodos }: { videos: readonly VideoPorVencer[]; todos: boolean; verTodos: () => void }) {
  const visibles = todos ? videos : videos.slice(0, PRIMEROS);
  return (
    <section className="aviso-vencimientos" aria-labelledby="titulo-vencimientos">
      <h2 id="titulo-vencimientos">
        {videos.length === 1 ? "Un video se borra pronto" : `${videos.length} videos se borran pronto`}
      </h2>
      <p>Guardamos los videos 30 días. Descarga los que quieras conservar; tus textos no se borran.</p>
      <ul>
        {visibles.map((v) => (
          <li key={v.url}>
            <span className="aviso-vencimientos-texto">
              <strong>{nombreFuente(v.fuente)}</strong>
              <span>
                Se borra {cuantoFalta(v.vence)} ({fechaLarga(v.vence)})
              </span>
            </span>
            <a className="boton boton--secundaria" href={v.url} download aria-label={`Descargar el video de ${nombreFuente(v.fuente)}`}>
              ⬇ Descargar
            </a>
          </li>
        ))}
      </ul>
      {visibles.length < videos.length && (
        <button type="button" className="boton-mas" aria-expanded={false} onClick={verTodos}>
          Ver los {videos.length} videos
        </button>
      )}
    </section>
  );
}
