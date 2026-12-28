/**
 * «Nuevo carrusel» (P3): elegir o subir la fuente, tocar una plantilla y apretar ▶. El lienzo se conecta solo.
 *
 * Design thinking: un solo botón principal grande; las plantillas son tarjetas para tocar (no una lista);
 * lo que falta se dice al lado del botón (no un botón muerto sin explicación); la última elección se recuerda
 * para repetir con un toque («▶ Generar otro»).
 */
import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import {
  ENTREGAS, camposDeEntrega, cifraGigante, dondeVaElCredito, esReelSolo, descripcionCorta, entregaDe, rotuloGenerar, tituloEntrega, enlaceValido, esCarrusel, esPdf, elegirOrigen, conFotosVigentes, fotosVigentes, origenDeFotos, esPosterPlantilla, estiloPoster, disenoDeCarrusel, ordenDiseno, faltas, iniciarRun, nombrePlantilla, pedirFotos, pedirFuentes, pedirPlantillas,
  subirFuente, tieneSubmenu,
  nombreCorto,
  resumenPedido,
} from "./api.ts";
import type { Entrega, Foto, Fuente, Idioma, Pedido, PermisoFotos, Pieza, Plantilla } from "./api.ts";
import { PasoVideo } from "./PasoVideo.tsx";
import { FotosDelCarrusel } from "./FotosDelCarrusel.tsx";
import { OrigenFotos } from "./OrigenFotos.tsx";
import { HUECOS_POR_DEFECTO, HUECOS_REEL, depurar, tocarFoto, urlsPorHueco } from "./tiraFotos.ts";
import { revisarVersion } from "../lib/version.ts";
import { notaCupo, verCuenta } from "../cuenta/cuentaApi.ts";
import type { Molde } from "../timeline/types.ts";
import { LetrasConEfecto, SlidesEspeciales, efectosDe } from "./SlidesEspeciales.tsx";
import { PUBLICACIONES, avisoDiseno, recomendada } from "./publicacion.ts";
import { VistaPrevia } from "./VistaPrevia.tsx";
import { FuenteYFotos } from "./FuenteYFotos.tsx";
import { VerEjemplo } from "./Ejemplo.tsx";
import { Credito } from "./Credito.tsx";
import { useFijoSiCabe } from "./fijoSiCabe.ts";
import { autorDe, esNombreDeArchivo, recordarAutor } from "./autores.ts";
import { irAlPaso } from "./irAlPaso.ts";
import type { Propuesta } from "./ideas.ts";

// c5-7a · Remotion pesa: el panel del Reel se baja solo si se elige Reel.
const VistaReel = lazy(() => import("./VistaReel.tsx"));

const GUARDADO = "nuevo-carrusel"; // localStorage: la última elección

// PO1-c3 · Cómo se presenta cada objetivo del póster (la plantilla del catálogo dice su objetivo en `tipo_mensaje`).
const OBJETIVOS_POSTER: Record<string, { nombre: string; desc: string }> = {
  evento: { nombre: "Evento", desc: "Charla, taller o webinar: cuándo, dónde y cómo inscribirse" },
  promocion: { nombre: "Promoción", desc: "Una oferta clara y cómo conseguirla" },
  mensaje_central: { nombre: "Mensaje central", desc: "Una idea fuerza o un dato clave, con foto" },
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

// El permiso de fotos se recuerda POR ARCHIVO: cada PDF tiene sus derechos; uno nuevo vuelve a preguntar.
const PERMISOS = "permisos-fotos";

function permisoDe(nombre: string): PermisoFotos {
  try {
    const mapa = JSON.parse(localStorage.getItem(PERMISOS) ?? "{}") as Record<string, PermisoFotos>;
    return mapa[nombre] ?? "pendiente";
  } catch {
    return "pendiente";
  }
}

function recordarPermiso(nombre: string, permiso: PermisoFotos) {
  try {
    const mapa = JSON.parse(localStorage.getItem(PERMISOS) ?? "{}") as Record<string, PermisoFotos>;
    localStorage.setItem(PERMISOS, JSON.stringify({ ...mapa, [nombre]: permiso }));
  } catch {
    // sin localStorage: se vuelve a preguntar la próxima vez
  }
}

function leerGuardado(): Pedido {
  try {
    const crudo = localStorage.getItem(GUARDADO);
    if (!crudo) return INICIAL;
    const p: Pedido = { ...INICIAL, ...(JSON.parse(crudo) as Partial<Pedido>), fotosSobrePdf: undefined };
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
  const leerCupo = () => void verCuenta().then((r) => setCupo(r.ok && r.valor.cobro.uso ? notaCupo(r.valor.cobro.uso) : null));

  const cambiar = (parcial: Partial<Pedido>) => setPedido((p) => ({ ...p, ...parcial }));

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
    ? (posters.find((p) => p.id === pedido.poster?.plantilla)?.huecos ?? [])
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
      localStorage.setItem(GUARDADO, JSON.stringify(pedido));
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
  // PO1-c5: qué se entrega (pieza + Reel). Al pasar a póster sin tipo elegido, queda el primero (Evento): el ▶
  // nunca arranca muerto.
  const entrega = entregaDe(pedido);
  const conReel = pedido.video !== undefined;
  // c5-8e · «Reel» solo: fuente, tipo de publicación, estilo y música con su vista previa, fotos e idioma, sin nada del carrusel.
  const reelSolo = esReelSolo(pedido);
  const conEntrega = (p: Pedido, nueva: Entrega): Pedido => {
    const campos = camposDeEntrega(p, nueva);
    const primero = posters[0];
    return campos.pieza === "poster" && !p.poster && primero
      ? { ...p, ...campos, poster: { plantilla: primero.id, formato: primero.formato ?? "poster_4x5", objetivo: primero.tipo_mensaje ?? "evento" } }
      : { ...p, ...campos };
  };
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

  const falta = faltas(pedido, huecos.length > 0);
  // UX2 · Sin ningún documento todavía, los demás pasos no se pueden usar: aparecen cuando sube el primero.
  const primeraVez = fuentes !== null && fuentes.length === 0;

  return (
    <section className={primeraVez ? "nuevo-carrusel nuevo-carrusel-vacio" : "nuevo-carrusel"} aria-labelledby="titulo-nuevo">
      <h2 id="titulo-nuevo">{tituloEntrega(entrega)}</h2>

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
          {/* Al volver del ejemplo, lo que ya había elegido sigue ahí. */}
          <VerEjemplo primeraVez={primeraVez} alSalir={() => localStorage.setItem(GUARDADO, JSON.stringify(pedido))} />
          {/* El permiso de sus fotos vive en el paso «Fotos» (OrigenFotos), con la otra mitad de la decisión. */}
          {!primeraVez && (
          <div className="de-esta-fuente">
            <p className="de-esta-fuente-titulo">Sobre este documento</p>
            <Credito donde={dondeVaElCredito(pedido)} atribucion={pedido.atribucion} licencia={pedido.licencia} onCambiar={cambiar} />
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

      {/* 2 y 3 del póster: su tipo (cada uno es una plantilla) y el enlace que se vuelve QR. */}
      {esPoster && (
        <PasosPoster
          posters={posters}
          elegido={posterElegido}
          pedido={pedido}
          onCambiar={cambiar}
          fotos={urlsFotos}
        />
      )}

      {/* 3 del Reel solo (c5-8e): estilo y música en la columna derecha, con la vista previa arriba: se toca un
          estilo y se ve el cambio al lado, sin bajar. */}
      {reelSolo && pedido.video && (
        <PasoVideo numero={3} video={pedido.video} principal columna publicacion={pedido.publicacion} onCambiar={(video) => cambiar({ video })}>
          <Suspense fallback={<p className="vista-previa-aviso">Cargando la vista previa…</p>}>
            <VistaReel estilo={pedido.video.estilo} pista={pedido.video.pista} idioma={pedido.idioma}
              atribucion={pedido.atribucion} fotos={urlsFotos} efecto={pedido.video.efecto} efectoEn={pedido.video.efectoEn} />
          </Suspense>
        </PasoVideo>
      )}


      {/* 3. Fotos del carrusel (SD1f-6): qué foto va en cada slide, a la vista. PF1: en el póster, solo si el diseño
          tiene hueco de foto (paso 4, después del enlace). */}
      {(!esPoster || huecos.length > 0) && (
      <div className="paso paso-fotos" role="group" aria-labelledby="titulo-fotos">
        <span className="paso-numero" aria-hidden="true">{esPoster || reelSolo ? 4 : 3}</span>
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
        </div>
      </div>
      )}

      {/* 4. Idioma (5 en el póster con foto) */}
      <fieldset className="paso paso-idioma">
        <span className="paso-numero" aria-hidden="true">{reelSolo ? 5 : esPoster && huecos.length > 0 ? 5 : 4}</span>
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
        </div>
      </fieldset>
      )}

      {/* 5 o 6. Video (PO1-c5): solo con Reel. Se arma solo cuando apruebes la pieza. */}
      {conReel && !reelSolo && pedido.video && (
        <PasoVideo
          publicacion={esPoster ? undefined : pedido.publicacion}
          numero={esPoster ? (huecos.length > 0 ? 5 : 4) + 1 : 6}
          video={pedido.video}
          principal={entrega === "reel"}
          onCambiar={(video) => cambiar({ video })}
        />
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

/**
 * PO1-c3 · Pasos del póster: el tipo (tarjetas con la plantilla real, una por objetivo) y el enlace opcional del QR.
 * El tipo decide qué datos se verifican contra la fuente (en un evento: fecha, hora y lugar).
 */
function PasosPoster({
  posters, elegido, pedido, onCambiar, fotos,
}: {
  posters: Plantilla[];
  elegido: Plantilla | undefined;
  pedido: Pedido;
  onCambiar: (p: Partial<Pedido>) => void;
  fotos: (string | null)[];
}) {
  const enlaceMal = !enlaceValido(pedido.enlace);
  // Un diseño que no tiene el efecto elegido (los claros no llevan neón ni galaxia) vuelve a «Automático».
  const elegir = (p: Plantilla) =>
    onCambiar({
      poster: { plantilla: p.id, formato: p.formato ?? "poster_4x5", objetivo: p.tipo_mensaje ?? "" },
      ...(efectosDe(p).some((e) => e.id === (pedido.efecto ?? "auto")) ? {} : { efecto: "auto" as const }),
    });
  // PO1-d2: una tarjeta por TIPO (objetivo); su muestra es el estilo elegido si es de ese tipo, o el primero.
  const tipos = [...new Set(posters.map((p) => p.tipo_mensaje ?? ""))];
  const muestraDe = (tipo: string) =>
    elegido?.tipo_mensaje === tipo ? elegido : posters.find((p) => p.tipo_mensaje === tipo);
  const estilos = posters.filter((p) => p.tipo_mensaje === elegido?.tipo_mensaje);
  return (
    <>
      <fieldset className="paso paso-plantilla">
        <span className="paso-numero" aria-hidden="true">2</span>
        <div className="paso-cuerpo">
          <legend className="paso-titulo">Tipo de póster</legend>
          <VistaPrevia plantilla={elegido} variante="auto" composicion="auto" idioma={pedido.idioma}
            atribucion={pedido.atribucion} licencia={pedido.licencia} efecto={pedido.efecto ?? "auto"} fotos={fotos} />
          <div className="plantillas">
            {tipos.map((tipo) => {
              const p = muestraDe(tipo);
              if (!p) return null;
              const o = OBJETIVOS_POSTER[tipo] ?? { nombre: p.id, desc: p.descripcion };
              const activo = elegido?.tipo_mensaje === tipo;
              return (
                <label key={tipo} className={activo ? "plantilla plantilla-elegida" : "plantilla"}>
                  <input type="radio" name="tipo-poster" value={tipo} checked={activo}
                    onChange={() => elegir(p)} />
                  <span className="plantilla-muestra plantilla-muestra-poster" aria-hidden="true">
                    <img src={`/plantillas/${p.id}/template.svg`} alt="" loading="lazy" />
                  </span>
                  <span className="plantilla-nombre">{o.nombre}</span>
                  <span className="plantilla-desc" title={p.descripcion}>{o.desc}</span>
                </label>
              );
            })}
          </div>
          {/* Diseño: mosaico con los estilos del tipo elegido, como el del carrusel (pedido de Frank, 2026-12-24); la
              vista previa de arriba muestra el elegido. Los datos que se verifican son los mismos en todos. */}
          {estilos.length > 1 && (
            <div className="estilos-poster" role="radiogroup" aria-labelledby="titulo-diseno-poster">
              <span id="titulo-diseno-poster" className="estilos-poster-titulo">Diseño</span>
              <div className="plantillas plantillas-mosaico">
                {estilos.map((p) => (
                  <label key={p.id} className={elegido?.id === p.id ? "plantilla plantilla-elegida" : "plantilla"}
                    title={descripcionCorta(p.descripcion)}>
                    <input type="radio" name="diseno-poster" value={p.id} checked={elegido?.id === p.id}
                      onChange={() => elegir(p)} />
                    <span className="plantilla-muestra plantilla-muestra-poster" aria-hidden="true">
                      <img src={`/plantillas/${p.id}/template.svg`} alt="" loading="lazy" />
                    </span>
                    <span className="plantilla-nombre">{estiloPoster(p)}</span>
                    <span className="solo-lector">: {descripcionCorta(p.descripcion)}</span>
                  </label>
                ))}
              </div>
            </div>
          )}
          {elegido && estilos.length > 1 && <p className="paso-ayuda">{elegido.descripcion}</p>}
          {elegido?.efectos?.length ? (
            <LetrasConEfecto
              efecto={pedido.efecto}
              opciones={efectosDe(elegido)}
              ayuda="El efecto va en el título del póster. Los textos chicos quedan normales para que se lean bien."
              onCambiar={onCambiar}
            />
          ) : null}
        </div>
      </fieldset>

      <div className="paso paso-enlace">
        <span className="paso-numero" aria-hidden="true">3</span>
        <div className="paso-cuerpo">
          <label htmlFor="nuevo-enlace" className="paso-titulo">
            Enlace <span className="paso-opcional">(opcional)</span>
          </label>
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
      </div>
    </>
  );
}

/** «Celeste y azul» → «Celeste», «Aurora (magenta a cian)» → «Aurora»: el nombre completo queda en el tooltip. */

/**
 * Submenú de la plantilla elegida: paleta de color y forma. Se abre debajo de las tarjetas al tocar una plantilla
 * que las tiene (hoy Geométrica y Cápsula). «Automático»: la paleta es la original del diseño (2026-12-24); la forma se sortea en cada run. Radios nativos:
 * teclado y lector de pantalla gratis; cada color se ve como muestra, no solo como nombre.
 */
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

function SubmenuPlantilla({
  plantilla,
  variante,
  composicion,
  onCambiar,
}: {
  plantilla: Plantilla | undefined;
  variante: string;
  composicion: string;
  onCambiar: (p: Partial<Pedido>) => void;
}) {
  if (!plantilla || !tieneSubmenu(plantilla)) return null;
  const variantes = plantilla.variantes ?? [];
  const formas = plantilla.composiciones ?? [];
  return (
    <div className="submenu-plantilla" role="group" aria-label={`Opciones de ${nombrePlantilla(plantilla.id)}`}>
      {variantes.length > 1 && (
        <div className="submenu-fila">
          {/* Una fila de puntos de color: el nombre, solo del elegido (al lado de la pregunta) y en el globo. */}
          <span className="submenu-titulo">
            ¿Qué colores?{" "}
            <span className="colores-elegido">
              {variante === "auto" ? "Automático" : nombreCorto(variantes.find((v) => v.id === variante)?.nombre ?? "")}
            </span>
          </span>
          <div className="colores-puntos">
            {[{ id: "auto", nombre: "Automático: la original del diseño", colores: [] as string[] }, ...variantes].map((v) => (
              <label key={v.id} className={variante === v.id ? "color-punto elegido" : "color-punto"} title={v.nombre}>
                <input
                  type="radio"
                  name="variante"
                  checked={variante === v.id}
                  onChange={() => onCambiar({ variante: v.id })}
                />
                <span
                  className={v.id === "auto" ? "color-muestra color-auto" : "color-muestra"}
                  aria-hidden="true"
                  style={v.colores.length > 0 ? { background: `conic-gradient(${[...v.colores, v.colores[0]].join(", ")})` } : undefined}
                >
                  {v.id === "auto" ? "✦" : null}
                </span>
                <span className="solo-lector">{v.id === "auto" ? "Automático" : nombreCorto(v.nombre)}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {formas.length > 1 && (
        <div className="submenu-fila">
          <span className="submenu-titulo">¿Qué forma?</span>
          <div className="segmentos">
            {[{ id: "auto", nombre: "Automática" }, ...formas].map((c) => (
              <label key={c.id} className={composicion === c.id ? "segmento segmento-activo" : "segmento"}>
                <input
                  type="radio"
                  name="composicion"
                  checked={composicion === c.id}
                  onChange={() => onCambiar({ composicion: c.id })}
                />
                {c.id === "auto" ? "Automática" : c.nombre.replace("Hexagonos", "Hexágonos")}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
