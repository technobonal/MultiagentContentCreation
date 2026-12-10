/**
 * «Nuevo carrusel» (P3): elegir o subir la fuente, tocar una plantilla y apretar ▶. El lienzo se conecta solo.
 *
 * Design thinking: un solo botón principal grande; las plantillas son tarjetas para tocar (no una lista);
 * lo que falta se dice al lado del botón (no un botón muerto sin explicación); la última elección se recuerda
 * para repetir con un toque («▶ Generar otro»).
 */
import { useEffect, useRef, useState } from "react";
import {
  descripcionCorta, esPdf, faltantes, iniciarRun, nombrePlantilla, pedirFuentes, pedirPlantillas, rotuloSubmenu,
  subirFuente, tieneSubmenu,
} from "./api.ts";
import type { Fuente, Idioma, Pedido, PermisoFotos, Plantilla } from "./api.ts";
import { revisarVersion } from "../lib/version.ts";
import { notaCupo, verCuenta } from "../cuenta/cuentaApi.ts";
import { VistaPrevia } from "./VistaPrevia.tsx";

const GUARDADO = "nuevo-carrusel"; // localStorage: la última elección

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
    return crudo ? { ...INICIAL, ...(JSON.parse(crudo) as Partial<Pedido>) } : INICIAL;
  } catch {
    return INICIAL;
  }
}

const KB = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);

/** Autor sugerido a partir del nombre del archivo («guia_scrum.pdf» → «guia scrum»). */
const sugerirAutor = (nombre: string) => nombre.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();

export function NuevoCarrusel({ onIniciado, enCurso }: { onIniciado: (runId: string) => void; enCurso: boolean }) {
  const [pedido, setPedido] = useState<Pedido>(leerGuardado);
  const [fuentes, setFuentes] = useState<Fuente[] | null>(null);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<"subiendo" | "iniciando" | null>(null);
  const [cupo, setCupo] = useState<string | null>(null); // «Te quedan 4 de 5 hoy» (solo con cuentas y con límite)
  const archivo = useRef<HTMLInputElement>(null);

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
        atribucion: elegir ? sugerirAutor(nombre) : p.atribucion || sugerirAutor(nombre),
      };
    });
  }

  useEffect(() => {
    void cargarFuentes();
    void pedirPlantillas().then((r) => (r.ok ? setPlantillas(r.datos) : setError(r.error)));
    leerCupo();
  }, []);

  async function subir(f: File) {
    setError(null);
    setOcupado("subiendo");
    const r = await subirFuente(f);
    setOcupado(null);
    if (!r.ok) return setError(r.error);
    await cargarFuentes(r.datos);
  }

  async function generar() {
    setError(null);
    setOcupado("iniciando");
    // Pestaña vieja (otra versión de los contratos): se guarda la elección y se recarga antes de lanzar.
    if (await revisarVersion(fetch, undefined, document)) {
      localStorage.setItem(GUARDADO, JSON.stringify(pedido));
      return setOcupado(null);
    }
    const r = await iniciarRun(pedido);
    setOcupado(null);
    if (!r.ok) return setError(r.error);
    localStorage.setItem(GUARDADO, JSON.stringify(pedido));
    leerCupo();
    onIniciado(r.datos); // pasa a la pantalla «Construcción» del run
  }

  const falta = faltantes(pedido);
  const listo = falta.length === 0 && ocupado === null;

  return (
    <section className="nuevo-carrusel" aria-labelledby="titulo-nuevo">
      <h2 id="titulo-nuevo">Nuevo carrusel</h2>

      {/* 1. Fuente */}
      <div className="paso paso-fuente">
        <span className="paso-numero" aria-hidden="true">1</span>
        <div className="paso-cuerpo">
          <label htmlFor="nuevo-fuente" className="paso-titulo">
            Fuente
          </label>
          <div className="fila-fuente">
            <select
              id="nuevo-fuente"
              value={pedido.fuente}
              disabled={fuentes === null || fuentes.length === 0}
              onChange={(e) => {
                const nombre = e.currentTarget.value;
                cambiar({ fuente: nombre, atribucion: sugerirAutor(nombre), fotos: permisoDe(nombre) });
              }}
            >
              {fuentes === null && <option>Cargando…</option>}
              {fuentes?.length === 0 && <option value="">Todavía no hay fuentes: subí una</option>}
              {fuentes?.map((f) => (
                <option key={f.nombre} value={f.nombre}>
                  {f.nombre} · {f.tipo.toUpperCase()} · {KB(f.bytes)}
                </option>
              ))}
            </select>
            <button
              type="button"
              className="boton-subir"
              onClick={() => archivo.current?.click()}
              disabled={ocupado !== null}
            >
              {ocupado === "subiendo" ? "Subiendo…" : "⤒ Subir PDF, TXT o MD"}
            </button>
            <input
              ref={archivo}
              type="file"
              accept=".pdf,.md,.txt"
              hidden
              onChange={(e) => {
                const f = e.currentTarget.files?.[0];
                e.currentTarget.value = ""; // permite volver a subir el mismo archivo
                if (f) void subir(f);
              }}
            />
          </div>
          <div className="fila-credito">
            <label>
              Autor de la fuente <span className="ayuda">(va en el último slide)</span>
              <input value={pedido.atribucion} onChange={(e) => cambiar({ atribucion: e.currentTarget.value })} />
            </label>
            <label>
              Licencia
              <input value={pedido.licencia} onChange={(e) => cambiar({ licencia: e.currentTarget.value })} />
            </label>
          </div>
          {esPdf(pedido.fuente) && (
            <PermisoDeFotos
              permiso={pedido.fotos}
              licencia={pedido.licenciaFotos}
              onDecidir={(permiso) => {
                recordarPermiso(pedido.fuente, permiso);
                cambiar({ fotos: permiso });
              }}
              onLicencia={(licenciaFotos) => cambiar({ licenciaFotos })}
            />
          )}
        </div>
      </div>

      {/* 2. Plantilla: tarjetas para tocar (radios nativos: teclado y lector de pantalla gratis) */}
      <fieldset className="paso paso-plantilla">
        <span className="paso-numero" aria-hidden="true">2</span>
        <div className="paso-cuerpo">
          <legend className="paso-titulo">Plantilla</legend>
          <VistaPrevia
            plantilla={plantillas.find((p) => p.id === pedido.plantilla)}
            variante={pedido.variante}
            composicion={pedido.composicion}
            idioma={pedido.idioma}
            atribucion={pedido.atribucion}
            licencia={pedido.licencia}
          />
          <div className="plantillas">
            {[{ id: "auto", descripcion: "La elige el estratega según la fuente", fondos: [] as string[] }, ...plantillas].map(
              (p) => (
                <label key={p.id} className={pedido.plantilla === p.id ? "plantilla plantilla-elegida" : "plantilla"}>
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
                  <span className="plantilla-desc" title={p.descripcion}>
                    {descripcionCorta(p.descripcion)}
                  </span>
                  {/* La pista «colores y forma» solo en la elegida: en las otras parecía un botón que no hace nada. */}
                  {pedido.plantilla === p.id && tieneSubmenu(p as Plantilla) && (
                    <span className="plantilla-opciones" aria-hidden="true">
                      ▾ {rotuloSubmenu(p as Plantilla)}
                    </span>
                  )}
                </label>
              ),
            )}
          </div>
          <SubmenuPlantilla
            plantilla={plantillas.find((p) => p.id === pedido.plantilla)}
            variante={pedido.variante}
            composicion={pedido.composicion}
            onCambiar={cambiar}
          />
        </div>
      </fieldset>

      {/* 3. Idioma */}
      <fieldset className="paso paso-idioma">
        <span className="paso-numero" aria-hidden="true">3</span>
        <div className="paso-cuerpo">
          <legend className="paso-titulo">Idioma del carrusel</legend>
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

      <div className="accion-principal">
        <button type="button" className="boton-play" disabled={!listo} onClick={() => void generar()}>
          <span aria-hidden="true">▶</span>{" "}
          {ocupado === "iniciando" ? "Iniciando…" : enCurso ? "Generar otro" : "Generar carrusel"}
        </button>
        <p className="accion-nota" aria-live="polite">
          {error ? (
            <span className="accion-error" role="alert">
              {error}
            </span>
          ) : falta.length > 0 ? (
            falta[0]
          ) : (
            <>
              Tarda unos 2 minutos. Mirá cómo lo arman los agentes abajo, en vivo.
              {cupo && <span className="accion-cupo"> · {cupo}</span>}
            </>
          )}
        </p>
      </div>
    </section>
  );
}

/**
 * Permiso para usar las fotos del PDF. Mientras no se decide, la tarjeta TITILA (aurora) y el ▶ explica que falta
 * decidir: nadie publica fotos ajenas sin querer. Decidido, queda una línea tranquila con «Cambiar».
 */
function PermisoDeFotos({
  permiso,
  licencia,
  onDecidir,
  onLicencia,
}: {
  permiso: PermisoFotos;
  licencia: string;
  onDecidir: (p: PermisoFotos) => void;
  onLicencia: (texto: string) => void;
}) {
  if (permiso === "pendiente") {
    return (
      <div className="permiso-fotos permiso-pendiente" role="group" aria-labelledby="permiso-fotos-texto">
        <p id="permiso-fotos-texto">
          <span aria-hidden="true">📷</span> <strong>Este PDF puede traer fotos.</strong> ¿Tenés permiso para usarlas
          en el carrusel?
        </p>
        <div className="permiso-botones">
          <button type="button" className="boton boton--principal permiso-si" onClick={() => onDecidir("si")}>
            Sí, usar las fotos
          </button>
          <button type="button" className="boton boton--secundaria" onClick={() => onDecidir("no")}>
            No, solo texto
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="permiso-fotos permiso-decidido">
      {permiso === "si" ? (
        <label className="permiso-licencia">
          <span>
            <span aria-hidden="true">📷</span> Fotos permitidas · licencia
          </span>
          <input value={licencia} onChange={(e) => onLicencia(e.currentTarget.value)} />
        </label>
      ) : (
        <span>
          <span aria-hidden="true">📷</span> Sin fotos: el carrusel sale solo con texto
        </span>
      )}
      <button type="button" className="boton boton--sutil boton--chico permiso-cambiar" onClick={() => onDecidir("pendiente")}>
        Cambiar
      </button>
    </div>
  );
}

/** «Celeste y azul» → «Celeste», «Aurora (magenta a cian)» → «Aurora»: el nombre completo queda en el tooltip. */
const nombreCorto = (nombre: string) => nombre.split(/\s|\(/)[0] || nombre;

/**
 * Submenú de la plantilla elegida: paleta de color y forma. Se abre debajo de las tarjetas al tocar una plantilla
 * que las tiene (hoy Geométrica y Cápsula). «Automático» = se sortea en cada run, como antes. Radios nativos:
 * teclado y lector de pantalla gratis; cada color se ve como muestra, no solo como nombre.
 */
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
          <span className="submenu-titulo">Colores</span>
          <div className="segmentos">
            {[{ id: "auto", nombre: "Automático", colores: [] as string[] }, ...variantes].map((v) => (
              <label key={v.id} className={variante === v.id ? "segmento segmento-activo" : "segmento"} title={v.nombre}>
                <input
                  type="radio"
                  name="variante"
                  checked={variante === v.id}
                  onChange={() => onCambiar({ variante: v.id })}
                />
                <span className="submenu-opcion">
                  {v.colores.length > 0 && (
                    <span
                      className="submenu-muestra"
                      aria-hidden="true"
                      style={{ background: `linear-gradient(90deg, ${v.colores.join(", ")})` }}
                    />
                  )}
                  {v.id === "auto" ? "Automático" : nombreCorto(v.nombre)}
                </span>
              </label>
            ))}
          </div>
        </div>
      )}
      {formas.length > 1 && (
        <div className="submenu-fila">
          <span className="submenu-titulo">Forma</span>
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
