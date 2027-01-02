/**
 * «Nuevo carrusel» (P3): elegir o subir la fuente, tocar una plantilla y apretar ▶. El lienzo se conecta solo.
 *
 * Design thinking: un solo botón principal grande; las plantillas son tarjetas para tocar (no una lista);
 * lo que falta se dice al lado del botón (no un botón muerto sin explicación); la última elección se recuerda
 * para repetir con un toque («▶ Generar otro»).
 */
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import {
  ENTREGAS, camposDeEntrega, cifraGigante, dondeVaElCredito, esReelSolo, descripcionCorta, entregaDe, rotuloGenerar, tituloEntrega, enlaceValido, esCarrusel, esPdf, elegirOrigen, conFotosVigentes, fotosVigentes, origenDeFotos, esPosterPlantilla, estiloPoster, disenoDeCarrusel, ordenDiseno, faltas, iniciarRun, nombrePlantilla, pedirFotos, pedirFuentes, pedirPlantillas,
  subirFuente,
  nombreCorto,
  resumenPedido,
  tieneSubmenu,
} from "./api.ts";
import type { Entrega, Foto, Fuente, Idioma, Pedido, Pieza, Plantilla } from "./api.ts";
import { Personalizar } from "./Personalizar.tsx";
import { PasoVideo } from "./PasoVideo.tsx";
import { FotosDelCarrusel } from "./FotosDelCarrusel.tsx";
import { OrigenFotos } from "./OrigenFotos.tsx";
import { HUECOS_POR_DEFECTO, HUECOS_REEL, depurar, tocarFoto, urlsPorHueco } from "./tiraFotos.ts";
import { revisarVersion } from "../lib/version.ts";
import { notaCupo, verCuenta } from "../cuenta/cuentaApi.ts";
import type { Molde } from "../timeline/types.ts";
import { LetrasConEfecto, SlidesEspeciales, efectoEnPalabras, efectosDe, resumenTamano } from "./SlidesEspeciales.tsx";
import { NOMBRE_TIPO_POSTER, PUBLICACIONES, avisoDiseno, nombrePublicacion, recomendada, recomendadoEnPoster } from "./publicacion.ts";
import { VistaPrevia } from "./VistaPrevia.tsx";
import { SubmenuPlantilla } from "./SubmenuPlantilla.tsx";
import { FilaMarca } from "./FilaMarca.tsx";
import { esMiMarca, estiloDeMarca, fijarMarca, tieneMarca, useMarca } from "../cuenta/marcaPropia.ts";
import { FuenteYFotos } from "./FuenteYFotos.tsx";
import { VerEjemplo } from "./Ejemplo.tsx";
import { Credito } from "./Credito.tsx";
import { useFijoSiCabe } from "./fijoSiCabe.ts";
import { autorDe, esNombreDeArchivo, recordarAutor } from "./autores.ts";
import { irAlPaso } from "./irAlPaso.ts";
import { BORRADOR, GUARDADO, guardarBorrador } from "./borrador.ts";
import { permisoDe, recordarPermiso } from "./permisoFotos.ts";
import type { Propuesta } from "./ideas.ts";

// c5-7a · Remotion pesa: el panel del Reel se baja solo si se elige Reel.
const VistaReel = lazy(() => import("./VistaReel.tsx"));

// E4 · Lo que la marca completa. Si ya tocó algo de esto antes de que llegue, manda lo que tocó.
const DE_MARCA: readonly (keyof Pedido)[] = ["idioma", "plantilla", "variante", "composicion", "tamanoLetra", "efecto", "poster"];

// PO1-c3 · Cómo se presenta cada objetivo del póster (la plantilla del catálogo dice su objetivo en `tipo_mensaje`).
const OBJETIVOS_POSTER: Record<string, { nombre: string; desc: string; icono: string }> = {
  evento: { nombre: NOMBRE_TIPO_POSTER.evento!, desc: "Tu documento tiene que decir cuándo y dónde es", icono: "▦" },
  promocion: { nombre: NOMBRE_TIPO_POSTER.promocion!, desc: "Una oferta clara y cómo conseguirla", icono: "◆" },
  mensaje_central: { nombre: NOMBRE_TIPO_POSTER.mensaje_central!, desc: "Una idea fuerza o un dato clave, con foto", icono: "✦" },
};
const ORDEN_OBJETIVOS = Object.keys(OBJETIVOS_POSTER);

const INICIAL: Pedido = {
  fuente: "",
  plantilla: "auto",
  variante: "auto",
  composicion: "auto",
  idioma: "es",
  atribucion: "",
  licencia: "Uso interno",
  fotos: "pendiente",
  licenciaFotos: "Fotos propias del autor",
};

function leerGuardado(): Pedido {
  try {
    const crudo = localStorage.getItem(GUARDADO);
    if (!crudo) return INICIAL;
    const p: Pedido = { ...INICIAL, ...(JSON.parse(crudo) as Partial<Pedido>) };
    // UF2 · El tipo de póster depende del documento: no se hereda de la pieza anterior, salvo al volver a un borrador.
    // Tampoco las fotos puestas sobre las del PDF.
    if (sessionStorage.getItem(BORRADOR) === null) p.poster = p.fotosSobrePdf = undefined;
    return esNombreDeArchivo(p.atribucion, p.fuente) ? { ...p, atribucion: autorDe(p.fuente) } : p;
  } catch {
    return INICIAL;
  }
}

interface Props {
  onIniciado: (runId: string) => void;
  enCurso: boolean;
  /** E3 · «Usar esta idea» en «Mis piezas»: deja el formulario listo y sube hasta él. Nunca genera sola. */
  propuesta?: Propuesta | null;
}

export function NuevoCarrusel({ onIniciado, enCurso, propuesta }: Props) {
  const [pedido, setPedido] = useState<Pedido>(leerGuardado);
  const fijoSiCabe = useFijoSiCabe<HTMLDivElement>(); // columna «Diseño» fija solo si entra (un único scroll)
  const [fuentes, setFuentes] = useState<Fuente[] | null>(null);
  const [catalogo, setCatalogo] = useState<Plantilla[]>([]); // carruseles y pósters
  const plantillas = useMemo(() => catalogo.filter(esCarrusel), [catalogo]);
  const posters = useMemo(
    // Solo los pósters con el mismo diseño que un carrusel (pedido de Frank, 2026-12-24), en el orden del carrusel.
    () => catalogo.filter((p) => esPosterPlantilla(p) && disenoDeCarrusel(p) !== null).sort(
      (a, b) => ORDEN_OBJETIVOS.indexOf(a.tipo_mensaje ?? "") - ORDEN_OBJETIVOS.indexOf(b.tipo_mensaje ?? "")
        || ordenDiseno(a) - ordenDiseno(b)),
    [catalogo],
  );
  const [error, setError] = useState<string | null>(null);
  const [ver, setVer] = useState<{ molde: Molde | null; vez: number }>(); // qué muestra la vista previa
  const [ocupado, setOcupado] = useState<"subiendo" | "iniciando" | null>(null);
  const [cupo, setCupo] = useState<string | null>(null); // «Te quedan 4 de 5 hoy» (solo con cuentas y con límite)
  const [fotos, setFotos] = useState<Foto[]>([]); // SD1f-6: tus fotos (las suben la zona de Fuente y la tira)

  // Sin cuentas /api/cuenta responde 409: no se muestra nada.
  const leerCupo = () => void verCuenta().then((r) => {
    setCupo(r.ok && r.valor.cobro.uso ? notaCupo(r.valor.cobro.uso) : null);
    if (r.ok) fijarMarca(r.valor.editable ? r.valor.usuario.marca : null);
  });

  // E4 · Cada pieza nueva arranca con la marca guardada, salvo que ya haya elegido algo o vuelva a un borrador.
  const marca = useMarca();
  const [tocado, setTocado] = useState(() => sessionStorage.getItem(BORRADOR) !== null);
  useEffect(() => sessionStorage.removeItem(BORRADOR), []);
  const marcaPuesta = useRef<unknown>(null);
  useEffect(() => {
    if (!tieneMarca(marca) || catalogo.length === 0 || tocado || marcaPuesta.current === marca) return;
    marcaPuesta.current = marca;
    setPedido((p) => ({ ...p, ...estiloDeMarca(p, marca, posters) }));
  }, [marca, catalogo, tocado, posters]);

  const cambiar = (parcial: Partial<Pedido>) => {
    if (DE_MARCA.some((c) => c in parcial)) setTocado(true);
    setPedido((p) => ({ ...p, ...parcial }));
  };

  async function cargarFuentes(elegir?: string) {
    const r = await pedirFuentes();
    if (!r.ok) return setError(r.error);
    setFuentes(r.datos);
    // Si la fuente guardada ya no existe, se elige la más reciente.
    setPedido((p) => {
      const nombre = elegir ?? (r.datos.some((f) => f.nombre === p.fuente) ? p.fuente : (r.datos[0]?.nombre ?? ""));
      return {
        ...p,
        fuente: nombre,
        fotos: permisoDe(nombre),
        atribucion: nombre === p.fuente ? p.atribucion || autorDe(nombre) : autorDe(nombre),
      };
    });
  }

  useEffect(() => {
    void cargarFuentes();
    void pedirPlantillas().then((r) => (r.ok ? setCatalogo(r.datos) : setError(r.error)));
    void pedirFotos().then((r) => {
      if (!r.ok) return;
      setFotos(r.datos);
      // Una foto recordada que ya no está no se manda (el servidor respondería 422).
      const existen = new Set(r.datos.map((f) => f.nombre));
      setPedido((p) => ({
        ...p,
        fotosPorSlide: Object.fromEntries(Object.entries(p.fotosPorSlide ?? {}).filter(([, n]) => existen.has(n))),
      }));
    });
    leerCupo();
  }, []);

  // SD1f-6: los huecos de imagen de la plantilla elegida (con «Automática», los de todas las de hoy).
  const plantilla = plantillas.find((p) => p.id === pedido.plantilla);
  // PF1: en el póster, los huecos del diseño elegido (Clásico y «Foto con título» tienen uno; los demás, ninguno).
  const huecos = pedido.pieza === "poster"
    ? ((pedido.poster ? posters.find((p) => p.id === pedido.poster?.plantilla) : posters[0])?.huecos ?? [])
    : esReelSolo(pedido) ? HUECOS_REEL // c5-8f: portada y escenas 2 y 3
    : plantilla?.huecos?.length ? plantilla.huecos : HUECOS_POR_DEFECTO;
  const porSlide = useMemo(() => depurar(fotosVigentes(pedido), huecos), [pedido, huecos]);
  const origen = origenDeFotos(pedido);
  const urlsFotos = useMemo(
    () => urlsPorHueco(porSlide, huecos), [porSlide, huecos],
  );

  // Sube una fuente desde la zona de archivos y la deja elegida; devuelve el error (o null) para mostrarlo ahí.
  async function subir(f: File): Promise<string | null> {
    setError(null);
    setOcupado("subiendo");
    const r = await subirFuente(f);
    setOcupado(null);
    if (!r.ok) return r.error;
    await cargarFuentes(r.datos);
    return null;
  }

  async function generar() {
    setError(null);
    setOcupado("iniciando");
    // Pestaña vieja (otra versión de los contratos): se guarda la elección y se recarga antes de lanzar.
    if (await revisarVersion(fetch, undefined, document)) {
      guardarBorrador(pedido);
      return setOcupado(null);
    }
    const r = await iniciarRun({ ...pedido, ...conFotosVigentes(pedido, porSlide) }); // solo los huecos de esta plantilla
    setOcupado(null);
    if (!r.ok) return setError(r.error);
    localStorage.setItem(GUARDADO, JSON.stringify(pedido));
    recordarAutor(pedido.fuente, pedido.atribucion);
    leerCupo();
    onIniciado(r.datos); // pasa a la pantalla «Construcción» del run
  }

  const pieza: Pieza = pedido.pieza ?? "carrusel";
  const esPoster = pieza === "poster";
  // PO1-c5: qué se entrega (pieza + Reel). El tipo de póster lo elige la persona (UF2): con «Evento» ya puesto, un
  // documento sin fecha ni lugar terminaba en rojo. Si falta, el ▶ lleva a ese paso.
  const entrega = entregaDe(pedido);
  const conReel = pedido.video !== undefined;
  // c5-8e · «Reel» solo: fuente, tipo de publicación, estilo y música con su vista previa, fotos e idioma, sin nada del carrusel.
  const reelSolo = esReelSolo(pedido);
  const conEntrega = (p: Pedido, nueva: Entrega): Pedido => {
    const q: Pedido = { ...p, ...camposDeEntrega(p, nueva) };
    // Pasar de carrusel a póster (o al revés) sin haber tocado el estilo: la otra pieza también sale con su marca.
    return tieneMarca(marca) && !tocado && posters.length > 0 ? { ...q, ...estiloDeMarca(q, marca, posters) } : q;
  };
  /** El tipo no es parte del estilo: conserva el diseño que eligió la persona; si no eligió, el de su marca o el recomendado. */
  const elegirTipo = (tipo: string) => setPedido((p) => {
    const delTipo = posters.filter((x) => x.tipo_mensaje === tipo);
    const anterior = posters.find((x) => x.id === p.poster?.plantilla);
    const nuevo = (tocado ? delTipo.find((x) => anterior && disenoDeCarrusel(x) === disenoDeCarrusel(anterior)) : undefined)
      ?? delTipo.find((x) => recomendadoEnPoster(tipo, disenoDeCarrusel(x))) ?? delTipo[0];
    if (!nuevo) return p;
    const q = { ...p, ...conPoster(nuevo, p.efecto) };
    return tieneMarca(marca) && !tocado ? { ...q, ...estiloDeMarca(q, marca, posters) } : q;
  });
  const elegirEntrega = (nueva: Entrega) => setPedido((p) => conEntrega(p, nueva));
  useEffect(() => {
    if (!propuesta) return;
    const { fuente, entrega: nueva, publicacion } = propuesta;
    setPedido((p) => ({
      ...conEntrega(p, nueva),
      fuente,
      publicacion,
      ...(fuente === p.fuente ? {} : { atribucion: autorDe(fuente), fotos: permisoDe(fuente) }),
    }));
    irAlPaso(".selector-entrega");
  }, [propuesta]); // eslint-disable-line react-hooks/exhaustive-deps
  const posterElegido = posters.find((p) => p.id === pedido.poster?.plantilla);
  // Un pedido guardado con un póster de estilo propio (ya no se ofrece) pasa al Oscuro de su tipo.
  useEffect(() => {
    const actual = pedido.poster;
    if (!actual || posters.length === 0 || posters.some((p) => p.id === actual.plantilla)) return;
    const delTipo = posters.filter((p) => p.tipo_mensaje === actual.objetivo);
    const otro = delTipo.find((p) => disenoDeCarrusel(p) === "oscuro") ?? delTipo[0] ?? posters[0];
    if (!otro) return;
    cambiar({ poster: { plantilla: otro.id, formato: otro.formato ?? "poster_4x5", objetivo: otro.tipo_mensaje ?? "" } });
  }, [pedido.poster, posters]); // eslint-disable-line react-hooks/exhaustive-deps

  const conFoto = posters.filter((p) => p.tipo_mensaje === posterElegido?.tipo_mensaje && (p.huecos?.length ?? 0) > 0);

  const falta = faltas(pedido, huecos.length > 0);
  // UX2 · Sin ningún documento todavía, los demás pasos no se pueden usar: aparecen cuando sube el primero.
  const primeraVez = fuentes !== null && fuentes.length === 0;

  return (
    <section className={primeraVez ? "nuevo-carrusel nuevo-carrusel-vacio" : "nuevo-carrusel"} aria-labelledby="titulo-nuevo">
      <div className="nuevo-cabecera">
        <h2 id="titulo-nuevo">{tituloEntrega(entrega)}</h2>
        {/* Al volver del ejemplo, lo que ya había elegido sigue ahí. */}
        <VerEjemplo alSalir={() => guardarBorrador(pedido)} />
      </div>

      {/* PO1-c5 · Qué se entrega: cinco tarjetas (radios nativos: teclado y lector de pantalla gratis). El Reel sale
          siempre de una pieza verificada: sus textos son el guion fiel del video. */}
      <fieldset className="selector-entrega">
        <legend className="solo-lector">¿Qué quieres crear?</legend>
        {ENTREGAS.map(({ id, nombre, desc, icono }) => (
          <label key={id} className={entrega === id ? "pieza pieza-elegida" : "pieza"}>
            <input type="radio" name="entrega" checked={entrega === id} onChange={() => elegirEntrega(id)} />
            <span className="pieza-icono" aria-hidden="true"><span className="pieza-simbolo">{icono}</span></span>
            <span className="pieza-nombre">{nombre}</span>
            <span className="pieza-desc">{desc}</span>
          </label>
        ))}
        {!primeraVez && !reelSolo && (
          <FilaMarca
            marca={marca}
            puesta={tieneMarca(marca) && esMiMarca(pedido, marca, posters)}
            onUsar={() => tieneMarca(marca) && setPedido((p) => ({ ...p, ...estiloDeMarca(p, marca, posters) }))}
          />
        )}
      </fieldset>

      {/* 1. Fuente */}
      <div className="paso paso-fuente">
        <span className="paso-numero" aria-hidden="true">1</span>
        <div className="paso-cuerpo">
          <label htmlFor="nuevo-fuente" className="paso-titulo">
            Tu documento
          </label>
          <FuenteYFotos
            fuentes={fuentes}
            elegida={pedido.fuente}
            ocupado={ocupado === "iniciando"}
            onElegir={(nombre) => cambiar({ fuente: nombre, atribucion: autorDe(nombre), fotos: permisoDe(nombre) })}
            onSubirFuente={subir}
            onFotoSubida={(foto) => {
              // Soltada en la zona de Fuente: queda en tus fotos y entra sola al primer hueco libre de la tira.
              setFotos((actuales) => [foto, ...actuales]);
              // Con «Sin fotos» elegido, soltar una foto es cambiar de idea: pasa a «Mis fotos».
              setPedido((p) => {
                // Subir una foto es querer usarla: sale de «Sin fotos» y, en el póster (una sola), también del PDF.
                const o = origenDeFotos(p);
                const q = o === "ninguna" || (o === "pdf" && p.pieza === "poster") ? { ...p, ...elegirOrigen(p, "mias") } : p;
                return { ...q, ...conFotosVigentes(q, tocarFoto(depurar(fotosVigentes(q), huecos), foto.nombre, huecos, null)) };
              });
            }}
          />
          {/* El permiso de sus fotos vive en el paso «Fotos» (OrigenFotos), con la otra mitad de la decisión. */}
          {!primeraVez && (
          <div className="de-esta-fuente">
            <p className="de-esta-fuente-titulo">Sobre este documento</p>
            <Credito marca={tieneMarca(marca) ? marca.nombre : ""} donde={dondeVaElCredito(pedido)} atribucion={pedido.atribucion} licencia={pedido.licencia} onCambiar={cambiar} />
          </div>
          )}
        </div>
      </div>

      {!primeraVez && (
      <>
      {/* 2. Qué se publica (carrusel y, desde R3, Reel): primero el QUÉ, después el CÓMO. Chips de una línea; el ejemplo, solo del elegido
          (divulgación progresiva). Marca los diseños que le van en el paso 5. */}
      {!esPoster && (
      <fieldset className="paso paso-publicacion">
        <span className="paso-numero" aria-hidden="true">2</span>
        <div className="paso-cuerpo">
          <legend className="paso-titulo">¿Qué quieres publicar?</legend>
          <div className="publicacion-opciones">
            {PUBLICACIONES.map((t) => (
              <label
                key={t.id}
                className={pedido.publicacion === t.id ? "publicacion-opcion elegida" : "publicacion-opcion"}
                title={t.ejemplo}
              >
                <input
                  type="radio"
                  name="publicacion"
                  checked={pedido.publicacion === t.id}
                  onChange={() => cambiar({ publicacion: t.id })}
                  // Tocar el ya elegido lo suelta: el paso es opcional (un radio solo no se desmarca).
                  onClick={() => { if (pedido.publicacion === t.id) cambiar({ publicacion: undefined }); }}
                />
                <span className="publicacion-icono" aria-hidden="true">{t.icono}</span>
                {t.nombre}
              </label>
            ))}
          </div>
          <p className="paso-ayuda" aria-live="polite">
            {pedido.publicacion
              ? `${PUBLICACIONES.find((t) => t.id === pedido.publicacion)?.ejemplo ?? ""} · Tócalo de nuevo para quitarlo.`
              : reelSolo
                ? "Opcional. Elige uno: te recomendamos estilos y el Director escribe con ese enfoque."
                : "Opcional. Elige uno y te recomendamos los diseños que le van."}
          </p>
        </div>
      </fieldset>
      )}

      {/* 2 del póster: su tipo, que decide qué datos se verifican contra el documento. */}
      {esPoster && (
      <fieldset className="paso paso-publicacion">
        <span className="paso-numero" aria-hidden="true">2</span>
        <div className="paso-cuerpo">
          <legend className="paso-titulo">¿Qué quieres publicar?</legend>
          <div className="publicacion-opciones">
            {[...new Set(posters.map((p) => p.tipo_mensaje ?? ""))].map((tipo) => {
              const o = OBJETIVOS_POSTER[tipo] ?? { nombre: tipo, desc: "", icono: "✦" };
              const activo = posterElegido?.tipo_mensaje === tipo;
              return (
                <label key={tipo} className={activo ? "publicacion-opcion elegida" : "publicacion-opcion"} title={o.desc}>
                  <input type="radio" name="tipo-poster" value={tipo} checked={activo} onChange={() => elegirTipo(tipo)} />
                  <span className="publicacion-icono" aria-hidden="true">{o.icono}</span>
                  {o.nombre}
                </label>
              );
            })}
          </div>
          <p className="paso-ayuda" aria-live="polite">
            {posterElegido
              ? `${OBJETIVOS_POSTER[posterElegido.tipo_mensaje ?? ""]?.desc ?? ""}.`
              : "Elige uno. Para «Evento», tu documento tiene que decir cuándo y dónde es."}
          </p>
        </div>
      </fieldset>
      )}

      {/* 3. Fotos del carrusel (SD1f-6): qué foto va en cada slide, a la vista. UF4: el paso está siempre, también en
          el póster con un diseño sin foto (lo dice y nombra los que llevan): así los números no cambian. */}
      <div className="paso paso-fotos" role="group" aria-labelledby="titulo-fotos">
        <span className="paso-numero" aria-hidden="true">3</span>
        <div className="paso-cuerpo">
          <p id="titulo-fotos" className="paso-titulo">
            {reelSolo ? (
              "Fotos del Reel"
            ) : esPoster ? (
              "Foto del póster"
            ) : (
              "Fotos del carrusel"
            )}
          </p>
          {huecos.length === 0 ? (
            <p className="paso-ayuda">
              Este diseño va sin foto.{conFoto.length > 0 && ` Si quieres una, elige en el paso 5: ${conFoto.map(estiloPoster).join(", ")}.`}
            </p>
          ) : (
          <OrigenFotos
            fuente={pedido.fuente}
            origen={origen}
            singular={esPoster}
            licencia={pedido.licenciaFotos}
            onElegir={(o) => {
              if (esPdf(pedido.fuente)) recordarPermiso(pedido.fuente, o === "pdf" ? "si" : "no");
              cambiar(elegirOrigen(pedido, o));
            }}
            onLicencia={(licenciaFotos) => cambiar({ licenciaFotos })}
          >
            <FotosDelCarrusel
              huecos={huecos}
              porSlide={porSlide}
              onPorSlide={(tira) => cambiar(conFotosVigentes(pedido, tira))}
              fotos={fotos}
              setFotos={setFotos}
              delPdf={origen === "pdf"}
              poster={esPoster}
              ocupado={ocupado === "iniciando"}
            />
          </OrigenFotos>
          )}
        </div>
      </div>

      {/* 4. Idioma */}
      <fieldset className="paso paso-idioma">
        <span className="paso-numero" aria-hidden="true">4</span>
        <div className="paso-cuerpo">
          <legend className="paso-titulo">{reelSolo ? "Idioma del Reel" : esPoster ? "Idioma del póster" : "Idioma del carrusel"}</legend>
          <div className="segmentos">
            {(
              [
                ["es", "Español"],
                ["pt-BR", "Português"],
              ] as [Idioma, string][]
            ).map(([id, nombre]) => (
              <label key={id} className={pedido.idioma === id ? "segmento segmento-activo" : "segmento"}>
                <input type="radio" name="idioma" checked={pedido.idioma === id} onChange={() => cambiar({ idioma: id })} />
                {nombre}
              </label>
            ))}
          </div>
        </div>
      </fieldset>

      {/* 5. Diseño (columna derecha, el «cómo se ve»): vista previa y tarjetas para tocar (radios nativos: teclado y
          lector de pantalla gratis). Los pasos 1 a 4 (el «qué») van a la izquierda: se lee en una sola dirección. */}
      {!esPoster && !reelSolo && (
      <fieldset className="paso paso-plantilla">
        <span className="paso-numero" aria-hidden="true">5</span>
        <div className="paso-cuerpo" ref={fijoSiCabe}>
          <legend className="paso-titulo">Diseño</legend>
          <p className="paso-ayuda">
            {pedido.publicacion
              ? "Los marcados «Recomendado» le van a tu publicación. Toca uno y míralo arriba."
              : "Toca un diseño y míralo arriba. Si no sabes cuál, deja «Automática»."}
          </p>
          <VistaPrevia
            plantilla={plantilla}
            tipo={nombrePublicacion(pedido.publicacion)}
            variante={pedido.variante}
            composicion={pedido.composicion}
            idioma={pedido.idioma}
            atribucion={pedido.atribucion}
            licencia={pedido.licencia}
            efecto={pedido.efecto ?? "auto"}
            mascota={pedido.mascota !== false}
            tamanoLetra={pedido.tamanoLetra}
            ver={ver}
            fotos={urlsFotos}
          />
          <div className="plantillas plantillas-mosaico">
            {[{ id: "auto", descripcion: "Lo elegimos según tu documento", fondos: [] as string[] }, ...plantillas].map(
              (p) => (
                <label
                  key={p.id}
                  className={pedido.plantilla === p.id ? "plantilla plantilla-elegida" : "plantilla"}
                  // La descripción va en el globo y para el lector de pantalla: en la tarjeta chica solo el nombre.
                  title={p.id === "auto" ? p.descripcion : descripcionCorta(p.descripcion)}
                >
                  <input
                    type="radio"
                    name="plantilla"
                    value={p.id}
                    checked={pedido.plantilla === p.id}
                    // Otra plantilla: su paleta y su forma vuelven a «automático» (las de la anterior no existen acá).
                    onChange={() => cambiar({ plantilla: p.id, variante: "auto", composicion: "auto" })}
                  />
                  <span
                    className={p.id === "auto" ? "plantilla-muestra plantilla-auto" : "plantilla-muestra"}
                    aria-hidden="true"
                  >
                    {/* La portada real de la plantilla (el SVG trae los 6 slides en fila: se ve el primero). */}
                    {p.id === "auto" ? "✦" : <img src={`/plantillas/${p.id}/template.svg`} alt="" loading="lazy" />}
                  </span>
                  <span className="plantilla-nombre">{p.id === "auto" ? "Automática" : nombrePlantilla(p.id)}</span>
                  {p.id !== "auto" && recomendada(p as Plantilla, pedido.publicacion) && (
                    <span className="plantilla-recomendada" title="Recomendado para tu publicación">
                      Recomendado
                    </span>
                  )}
                  <span className="solo-lector">: {p.id === "auto" ? p.descripcion : descripcionCorta(p.descripcion)}</span>
                </label>
              ),
            )}
          </div>
          <AvisoDiseno
            aviso={avisoDiseno(plantillas.find((p) => p.id === pedido.plantilla), pedido.publicacion, plantillas)}
            onUsar={(id) => cambiar({ plantilla: id, variante: "auto", composicion: "auto" })}
          />
          <Personalizar
            incluye={`${tieneSubmenu(plantilla) ? "Colores, t" : "T"}amaño de letra, letras con efecto y mascota`}
            resumen={resumenEstilo(pedido, plantilla)}
          >
            <SubmenuPlantilla
              plantilla={plantillas.find((p) => p.id === pedido.plantilla)}
              variante={pedido.variante}
              composicion={pedido.composicion}
              onCambiar={cambiar}
            />
            <SlidesEspeciales
              tamanoLetra={pedido.tamanoLetra}
              cifra={cifraGigante(pedido)}
              efecto={pedido.efecto}
              mascota={pedido.mascota !== false}
              onCambiar={cambiar}
              onVer={(molde) => setVer((v) => ({ molde, vez: (v?.vez ?? 0) + 1 }))}
            />
          </Personalizar>
        </div>
      </fieldset>
      )}

      {/* 5 del póster: diseño con su vista previa; el enlace del QR y las letras, en «Personalizar». */}
      {esPoster && <DisenoPoster posters={posters} elegido={posterElegido} pedido={pedido} onCambiar={cambiar} fotos={urlsFotos} />}

      {/* 5 del Reel solo (c5-8e): estilo y música en la columna derecha, con la vista previa arriba: se toca un
          estilo y se ve el cambio al lado, sin bajar. */}
      {reelSolo && pedido.video && (
        <PasoVideo numero={5} video={pedido.video} publicacion={pedido.publicacion} onCambiar={(video) => cambiar({ video })}>
          <Suspense fallback={<p className="vista-previa-aviso">Cargando la vista previa…</p>}>
            <VistaReel tipo={nombrePublicacion(pedido.publicacion)} estilo={pedido.video.estilo} pista={pedido.video.pista} idioma={pedido.idioma}
              atribucion={pedido.atribucion} fotos={urlsFotos} efecto={pedido.video.efecto} efectoEn={pedido.video.efectoEn} />
          </Suspense>
        </PasoVideo>
      )}

      {/* UF4 · El Reel de una pieza se elige UNA sola vez: al aprobarla, con sus textos ya verificados (`ElegirReel`). */}
      {conReel && !reelSolo && (
        <p className="nota-reel">
          <span aria-hidden="true">▶</span>
          <span><strong>Tu Reel lo armas después.</strong> Cuando apruebes el {esPoster ? "póster" : "carrusel"}, eliges su estilo, música, letras y fotos.</span>
        </p>
      )}

      <div className="accion-principal">
        <p className="accion-resumen">{resumenPedido(pedido, plantilla)}</p>
        {/* Si falta algo, el botón no queda muerto: lleva al paso que falta y lo resalta. */}
        <button type="button" className={falta.length > 0 ? "boton-play boton-play-falta" : "boton-play"} disabled={ocupado !== null}
          onClick={() => (falta[0] ? irAlPaso(falta[0].paso) : void generar())}>
          <span aria-hidden="true">▶</span>{" "}
          {ocupado === "iniciando" ? "Iniciando…" : enCurso ? "Generar otro" : rotuloGenerar(entrega)}
        </button>
        <p className="accion-nota" aria-live="polite">
          {error ? (
            <span className="accion-error" role="alert">
              {error}
            </span>
          ) : falta.length > 0 ? (
            falta[0]?.texto
          ) : (
            <>
              {entrega === "reel" // c5-8a: el Reel solo lo escribe UN Director, en segundos
                ? "Tarda unos segundos. Mira cómo el Director arma tu Reel, en vivo."
                : esPoster
                  ? "Tarda menos de un minuto. Mira cómo lo arma el Director creativo, en vivo."
                  : "Tarda unos 2 minutos. Mira cómo lo arman los agentes abajo, en vivo."}
              {cupo && <span className="accion-cupo"> · {cupo}</span>}
            </>
          )}
        </p>
      </div>
      </>
      )}
    </section>
  );
}

/** El póster elegido. Un diseño sin el efecto elegido (los claros no llevan neón ni galaxia) vuelve a «Automático». */
const conPoster = (p: Plantilla, efecto: Pedido["efecto"]): Partial<Pedido> => ({
  poster: { plantilla: p.id, formato: p.formato ?? "poster_4x5", objetivo: p.tipo_mensaje ?? "" },
  ...(efectosDe(p).some((e) => e.id === (efecto ?? "auto")) ? {} : { efecto: "auto" as const }),
});

/** Lo que tiene puesto «Personalizar» en el carrusel: «Neón · Mediana + cifra gigante · Automático · Con Kira». */
const resumenEstilo = (p: Pedido, plantilla: Plantilla | undefined) => {
  const color = plantilla?.variantes?.find((v) => v.id === p.variante);
  return [color && nombreCorto(color.nombre), `letra ${resumenTamano(p.tamanoLetra, cifraGigante(p)).toLocaleLowerCase()}`,
    efectoEnPalabras(p.efecto), p.mascota === false ? "sin mascota" : "con Kira"].filter(Boolean).join(" · ");
};

/**
 * Paso 5 del póster: los diseños del tipo elegido en mosaico, como en el carrusel, con su vista previa arriba. Los
 * datos que se verifican son los mismos en todos.
 */
function DisenoPoster({ posters, elegido, pedido, onCambiar, fotos }: {
  posters: Plantilla[];
  elegido: Plantilla | undefined;
  pedido: Pedido;
  onCambiar: (p: Partial<Pedido>) => void;
  fotos: (string | null)[];
}) {
  const fijoSiCabe = useFijoSiCabe<HTMLDivElement>();
  const enlaceMal = !enlaceValido(pedido.enlace);
  const estilos = elegido ? posters.filter((p) => p.tipo_mensaje === elegido.tipo_mensaje) : [];
  const conEfectos = Boolean(elegido?.efectos?.length);
  const resumen = [
    pedido.enlace?.trim() ? "con código QR" : "sin enlace",
    conEfectos && efectoEnPalabras(pedido.efecto),
  ].filter(Boolean).join(" · ");
  return (
    <fieldset className="paso paso-plantilla">
      <span className="paso-numero" aria-hidden="true">5</span>
      <div className="paso-cuerpo" ref={fijoSiCabe}>
        <legend className="paso-titulo">Diseño</legend>
        <p className="paso-ayuda">{elegido ? "Los marcados «Recomendado» le van a lo que quieres publicar. Toca uno y míralo arriba." : "Primero elige qué quieres publicar en el paso 2: aquí salen sus diseños."}</p>
        <VistaPrevia plantilla={elegido} tipo={NOMBRE_TIPO_POSTER[elegido?.tipo_mensaje ?? ""]} sinElegir="Aquí ves tu póster." variante="auto" composicion="auto" idioma={pedido.idioma}
          atribucion={pedido.atribucion} licencia={pedido.licencia} efecto={pedido.efecto ?? "auto"} fotos={fotos} />
        {estilos.length > 1 && (
          <div className="plantillas plantillas-mosaico" role="radiogroup" aria-label="Diseño del póster">
            {estilos.map((p) => (
              <label key={p.id} className={elegido?.id === p.id ? "plantilla plantilla-elegida" : "plantilla"}
                title={descripcionCorta(p.descripcion)}>
                <input type="radio" name="diseno-poster" value={p.id} checked={elegido?.id === p.id}
                  onChange={() => onCambiar(conPoster(p, pedido.efecto))} />
                <span className="plantilla-muestra plantilla-muestra-poster" aria-hidden="true">
                  <img src={`/plantillas/${p.id}/template.svg`} alt="" loading="lazy" />
                </span>
                <span className="plantilla-nombre">{estiloPoster(p)}</span>
                {recomendadoEnPoster(p.tipo_mensaje, disenoDeCarrusel(p)) && (
                  <span className="plantilla-recomendada" title="Recomendado para lo que quieres publicar">Recomendado</span>
                )}
                <span className="solo-lector">: {descripcionCorta(p.descripcion)}</span>
              </label>
            ))}
          </div>
        )}
        <Personalizar incluye={conEfectos ? "Enlace con código QR y letras con efecto" : "Enlace con código QR"} resumen={resumen}>
          <div className="paso-enlace">
            <label htmlFor="nuevo-enlace" className="mas-opciones-rotulo">Enlace con código QR</label>
            <input
              id="nuevo-enlace"
              className="campo-enlace"
              type="url"
              inputMode="url"
              placeholder="https://…"
              value={pedido.enlace ?? ""}
              aria-invalid={enlaceMal}
              aria-describedby="nuevo-enlace-ayuda"
              onChange={(e) => onCambiar({ enlace: e.currentTarget.value })}
            />
            <p id="nuevo-enlace-ayuda" className={enlaceMal ? "paso-ayuda paso-ayuda-error" : "paso-ayuda"}>
              {enlaceMal
                ? "Tiene que empezar con https://"
                : pedido.poster?.objetivo === "evento"
                  ? "La inscripción: se convierte en un código QR en el póster."
                  : "Se convierte en un código QR en el póster."}
            </p>
          </div>
          {conEfectos && (
            <LetrasConEfecto
              efecto={pedido.efecto}
              opciones={efectosDe(elegido)}
              ayuda="El efecto va en el título del póster. Los textos chicos quedan normales para que se lean bien."
              onCambiar={onCambiar}
            />
          )}
        </Personalizar>
      </div>
    </fieldset>
  );
}

/** El diseño elegido no le va al tipo de publicación: se avisa con una salida de un toque, nunca se bloquea. */
function AvisoDiseno({
  aviso,
  onUsar,
}: {
  aviso: { sugerida: Plantilla | undefined; tipo: string } | null;
  onUsar: (id: string) => void;
}) {
  if (!aviso) return null;
  const { sugerida, tipo } = aviso;
  return (
    <p className="aviso-diseno" role="status">
      <span>Este diseño no es el que más le va a una publicación de {tipo}. Puedes usarlo igual.</span>
      {sugerida && (
        <button type="button" className="aviso-diseno-usar" onClick={() => onUsar(sugerida.id)}>
          Usar {nombrePlantilla(sugerida.id)}
        </button>
      )}
    </p>
  );
}
