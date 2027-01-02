/**
 * «Mis piezas» (SD1f, E3): lo que la persona ya hizo, con su portada de verdad, y una idea para seguir.
 *
 * Tarjeta entera tocable. El estado va con palabra y punto de color, nunca solo color. Lo que espera una decisión va
 * primero: es lo único que pide una acción. Cada portada se pide recién cuando su tarjeta se acerca a la pantalla.
 * UF3: con más de 6 se puede buscar y filtrar; cada pieza se cancela, se repite o se borra acá mismo, y si una se está
 * generando la lista se actualiza sola y avisa cuando está lista.
 * Muestra 6 y deja ver el resto. Sin piezas, no aparece. Se retrae con «Ocultar» y lo recuerda en el navegador.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { fechaCorta } from "../aprendizaje/graficos.ts";
import { pedirFuentes } from "./api.ts";
import { ideasPara, type Hecha, type Propuesta } from "./ideas.ts";
import { estadoCarrusel, nombreFuente, ordenar, pedirMisCarruseles, textoRespaldo, type Tono } from "./misCarruseles.ts";
import type { Carrusel } from "./misCarruseles.ts";
import { avisarEnPestana } from "../lib/avisoEnPestana.ts";
import { AccionesPieza, type Momento } from "./AccionesPieza.tsx";
import { rotuloPieza } from "./publicacion.ts";
import { buscar, filtrosDe, NOMBRE_FILTRO, type Filtro } from "./buscarPiezas.ts";
import { fotoDePortada, pedirPortada, type PiezaHecha, type Portada } from "./portada.ts";
import { PortadaPieza } from "./PortadaPieza.tsx";

const PRIMERAS = 6;
const CADA_MS = 8_000; // cada cuánto se pregunta por las que se están generando
const MOMENTO: Readonly<Record<Tono, Momento>> = { curso: "curso", accion: "decidir", error: "mal", listo: "bien" };
const CLAVE_PLEGADO = "fidalia.mis-carruseles.plegado";
const PIEZAS: Readonly<Record<PiezaHecha, string>> = { carrusel: "Carrusel", poster: "Póster", reel: "Reel" };

type Portadas = Readonly<Record<string, Portada | null>>;

interface PropsPiezas {
  onAbrir: (runId: string) => void;
  onIdea: (p: Propuesta) => void;
  onRepetir?: () => void; // el formulario quedó completado como esa pieza: hay que volver a abrirlo
}

export function MisCarruseles({ onAbrir, onIdea, onRepetir = () => undefined }: PropsPiezas) {
  const [texto, setTexto] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [recien, setRecien] = useState<string | null>(null); // la que se terminó de generar mientras estaba acá
  const [lista, setLista] = useState<Carrusel[] | null>(null);
  const [portadas, setPortadas] = useState<Portadas>({});
  const [todas, setTodas] = useState(false);
  const [abierto, setAbierto] = useState(() => globalThis.localStorage?.getItem(CLAVE_PLEGADO) !== "1");

  function alternar() {
    globalThis.localStorage?.setItem(CLAVE_PLEGADO, abierto ? "1" : "0");
    setAbierto(!abierto);
  }

  useEffect(() => {
    let vigente = true;
    void pedirMisCarruseles().then((l) => vigente && setLista(l && ordenar(l)));
    return () => {
      vigente = false;
    };
  }, []);

  // Mientras haya una generándose, se pregunta cómo va; al pasar a «Espera tu decisión», se avisa.
  const generando = lista?.filter((c) => c.estado === "en_curso").map((c) => c.run_id).join() ?? "";
  useEffect(() => {
    if (!generando) return;
    const reloj = setInterval(() => void pedirMisCarruseles().then((l) => {
      if (!l) return;
      setLista(ordenar(l));
      const termino = l.find((c) => c.estado === "esperando_decision" && generando.split(",").includes(c.run_id));
      if (!termino) return;
      setRecien(termino.run_id);
      setPortadas(({ [termino.run_id]: _vieja, ...resto }) => resto); // la que se vio a medio hacer
      avisarEnPestana("Tu pieza está lista");
    }), CADA_MS);
    return () => clearInterval(reloj);
  }, [generando]);

  const cargar = useCallback((runId: string) => {
    void pedirPortada(runId).then((p) => setPortadas((m) => ({ ...m, [runId]: p })));
  }, []);

  // Los títulos llegan con cada portada: al empezar a buscar se piden los que faltan.
  const buscando = texto.trim() !== "";
  useEffect(() => {
    if (buscando) lista?.forEach((c) => portadas[c.run_id] === undefined && cargar(c.run_id));
  }, [buscando]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!lista || lista.length === 0) return null;
  const filtros = filtrosDe(lista);
  const vigente = filtros.some((f) => f.id === filtro) ? filtro : "todas"; // se borró la última de ese filtro
  const halladas = buscar(lista, texto, vigente, (id) => portadas[id]?.titulo ?? "");
  const visibles = todas || buscando ? halladas : halladas.slice(0, PRIMERAS);
  const sacar = (runId: string) => {
    setLista(lista.filter((c) => c.run_id !== runId));
    if (recien === runId) setRecien(null);
  };

  return (
    <section className="mis-carruseles" aria-labelledby="titulo-mis-carruseles">
      <header className="mis-carruseles-cabecera">
        <h2 id="titulo-mis-carruseles">Mis piezas</h2>
        <span className="mis-carruseles-cuenta">{lista.length}</span>
        <button
          type="button"
          className="boton boton--sutil boton--chico boton-retraer"
          aria-expanded={abierto}
          aria-controls="lista-mis-carruseles"
          onClick={alternar}
        >
          {abierto ? "Ocultar" : "Mostrar"}
          <span aria-hidden="true" className={abierto ? "flecha-retraer flecha-abierta" : "flecha-retraer"}>
            ▾
          </span>
        </button>
      </header>
      <div id="lista-mis-carruseles" className="mis-carruseles-cuerpo" hidden={!abierto}>
        <IdeaSiguiente lista={lista} portadas={portadas} onIdea={onIdea} />
        {lista.length > PRIMERAS && (
          <div className="piezas-buscar">
            <input type="search" className="piezas-buscar-campo" placeholder="Busca por título o documento" aria-label="Buscar en mis piezas"
              value={texto} onChange={(e) => setTexto(e.currentTarget.value)} />
            {filtros.length > 2 && (
              <div className="piezas-filtros" role="group" aria-label="Filtrar mis piezas">
                {filtros.map(({ id, cuantas }) => (
                  <button key={id} type="button" className="boton boton--secundaria boton--chico" aria-pressed={vigente === id} onClick={() => setFiltro(id)}>
                    {NOMBRE_FILTRO[id]} {cuantas}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {halladas.length === 0 && <p role="status" className="carrusel-detalle">No encontramos piezas con «{texto.trim()}».</p>}
        <ol className="piezas-galeria">
          {visibles.map((c) => (
            <li key={c.run_id}>
              <Tarjeta pieza={c} portada={portadas[c.run_id]} onCercana={cargar} onAbrir={onAbrir} />
              <AccionesPieza corto runId={c.run_id} momento={MOMENTO[estadoCarrusel(c.estado).tono]} onRepetir={onRepetir} onBorrada={() => sacar(c.run_id)} />
            </li>
          ))}
        </ol>
        {!buscando && halladas.length > PRIMERAS && (
          <button type="button" className="boton-mas" aria-expanded={todas} onClick={() => setTodas((v) => !v)}>
            {todas ? "Mostrar menos" : `Ver las ${halladas.length} piezas`}
          </button>
        )}
      </div>
      {recien && (
        <div className="pieza-lista" role="status">
          <span>Tu pieza está lista</span>
          <button type="button" className="boton boton-primario boton--chico" onClick={() => onAbrir(recien)}>Verla</button>
          <button type="button" className="boton boton--sutil boton--chico" onClick={() => setRecien(null)}>Después</button>
        </div>
      )}
    </section>
  );
}

interface PropsTarjeta {
  pieza: Carrusel;
  portada: Portada | null | undefined; // undefined: todavía no se pidió o está en camino
  onCercana: (runId: string) => void;
  onAbrir: (runId: string) => void;
}

function Tarjeta({ pieza: c, portada, onCercana, onAbrir }: PropsTarjeta) {
  const boton = useRef<HTMLButtonElement>(null);
  const estado = estadoCarrusel(c.estado);
  const respaldo = textoRespaldo(c);
  const documento = nombreFuente(c.fuente);
  const titulo = portada?.titulo || documento;
  const esReel = portada?.pieza === "reel";
  const foto = esReel && portada ? fotoDePortada(c.run_id, portada) : null;
  const claseFondo = esReel ? "pieza-sin-dibujo pieza-reel" : "pieza-sin-dibujo";

  useEffect(() => {
    if (portada !== undefined || !boton.current) return;
    if (typeof IntersectionObserver !== "function") return onCercana(c.run_id);
    const mirador = new IntersectionObserver((vistas) => {
      if (!vistas.some((v) => v.isIntersecting)) return;
      mirador.disconnect();
      onCercana(c.run_id);
    }, { rootMargin: "200px" });
    mirador.observe(boton.current);
    return () => mirador.disconnect();
  }, [c.run_id, portada, onCercana]);

  return (
    <button ref={boton} type="button" className={`pieza-tarjeta carrusel-${estado.tono}`} onClick={() => onAbrir(c.run_id)} title={c.run_id}>
      <span className={portada === undefined ? "pieza-portada pieza-portada-cargando" : "pieza-portada"}>
        {/* Debajo del dibujo: lo que se ve mientras carga, en un Reel o en una pieza que no llegó a dibujarse. */}
        <span className={claseFondo} aria-hidden="true">
          {foto && <img className="pieza-foto" src={foto} alt="" loading="lazy" />}
          {esReel && <span className="pieza-play">▶</span>}
          {portada !== undefined && <span className="pieza-sin-dibujo-titulo">{titulo}</span>}
        </span>
        {portada && <PortadaPieza portada={portada} />}
      </span>
      <span className="pieza-datos">
        <span className="pieza-titulo">{titulo}</span>
        <span className="carrusel-estado">
          <span className="carrusel-punto" aria-hidden="true" />
          {estado.texto}
        </span>
        <span className="carrusel-detalle">
          {portada && <span className="pieza-tipo">{rotuloPieza(PIEZAS[portada.pieza], {
            publicacion: portada.publicacion,
            plantilla: portada.eventos.flatMap((e) => (e.tipo === "plantilla_elegida" ? [e.payload.plantilla_id] : [])).at(-1),
          })}</span>}
          {portada && " · "}
          {c.fecha ? fechaCorta(c.fecha) : "—"}
        </span>
        {respaldo && <span className="carrusel-detalle">{respaldo}</span>}
      </span>
    </button>
  );
}

/** Una sola idea a la vez, sobre la última pieza aprobada cuyo documento sigue guardado. */
function IdeaSiguiente({ lista, portadas, onIdea }: { lista: readonly Carrusel[]; portadas: Portadas; onIdea: (p: Propuesta) => void }) {
  const [fuentes, setFuentes] = useState<ReadonlySet<string> | null>(null);
  const [vuelta, setVuelta] = useState(0);
  useEffect(() => {
    void pedirFuentes().then((r) => r.ok && setFuentes(new Set(r.datos.map((f) => f.nombre))));
  }, []);

  const ultima = lista.find((c) => c.estado.startsWith("aprobada") && fuentes?.has(c.fuente));
  const portada = ultima && portadas[ultima.run_id];
  const ideas = useMemo(() => {
    if (!ultima || !portada) return [];
    const hecha = (c: Carrusel, p: Portada): Hecha => ({ fuente: c.fuente, pieza: p.pieza, publicacion: p.publicacion });
    const hechas = lista.flatMap((c) => {
      const p = portadas[c.run_id];
      return p && c.estado.startsWith("aprobada") ? [hecha(c, p)] : [];
    });
    return ideasPara(hecha(ultima, portada), hechas);
  }, [lista, portadas, ultima, portada]);

  const idea = ideas[vuelta % Math.max(ideas.length, 1)];
  if (!idea || !ultima) return null;
  const { titulo, texto, ...propuesta } = idea;
  return (
    <aside className="idea-siguiente" aria-label="Idea para tu próxima pieza">
      <div className="idea-texto" aria-live="polite">
        <p className="idea-rotulo">Tu próxima pieza · con «{portada?.titulo || nombreFuente(ultima.fuente)}»</p>
        <p className="idea-titulo">{titulo}</p>
        <p className="idea-detalle">{texto}</p>
      </div>
      <div className="idea-acciones">
        <button type="button" className="boton boton-primario" onClick={() => onIdea(propuesta)}>Usar esta idea</button>
        {ideas.length > 1 && (
          <button type="button" className="boton boton--sutil" onClick={() => setVuelta((v) => v + 1)}>Otra idea</button>
        )}
      </div>
    </aside>
  );
}
