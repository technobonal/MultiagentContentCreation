/**
 * E4 · «Tu marca» en Mi cuenta: se carga una vez y cada pieza nueva arranca así. Dos preguntas: cómo firmas y qué
 * estilo usas. El estilo se elige tocando (las mismas tarjetas, colores y letras del formulario), con un solo botón.
 */
import { useEffect, useState, type FormEvent } from "react";
import { descripcionCorta, esCarrusel, nombrePlantilla, pedirPlantillas, type Plantilla } from "../generar/api.ts";
import { LetrasConEfecto, TAMANOS, efectosDe } from "../generar/SlidesEspeciales.tsx";
import { SubmenuPlantilla } from "../generar/SubmenuPlantilla.tsx";
import { guardarMarca, quitarLogo, subirLogo, type Ficha } from "./cuentaApi";
import { fijarMarca, firmaDe, tieneMarca, urlLogo, type Marca } from "./marcaPropia.ts";
import { LogoMarca, type CambioLogo } from "./LogoMarca.tsx";
import { AvisoForm, Tarjeta, type Aviso } from "./piezasCuenta.tsx";

const IDIOMAS = [["es", "Español"], ["pt-BR", "Português"]] as const;

const inicial = (ficha: Ficha): Marca =>
  tieneMarca(ficha.marca)
    ? { en_imagen: "si", ...ficha.marca }
    : { nombre: "", usuario: "", plantilla: "auto", variante: "auto", tamano_letra: "mediana", efecto: "auto", idioma: ficha.idioma, en_imagen: "si" };

export function TuMarca({ ficha, alGuardar, alCrear }: { ficha: Ficha; alGuardar: (f: Ficha) => void; alCrear: () => void }) {
  const [marca, setMarca] = useState<Marca>(() => inicial(ficha));
  const [disenos, setDisenos] = useState<Plantilla[]>([]);
  const [logo, setLogo] = useState<CambioLogo>(null); // se sube al guardar, con lo demás: un solo botón
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);

  useEffect(() => {
    void pedirPlantillas().then((r) =>
      r.ok ? setDisenos(r.datos.filter(esCarrusel)) : setAviso({ ok: false, texto: `No se pudieron cargar los diseños: ${r.error}` }));
  }, []);

  const cambiar = (parcial: Partial<Marca>) => {
    setAviso(null);
    setMarca((m) => ({ ...m, ...parcial }));
  };
  const diseno = disenos.find((d) => d.id === marca.plantilla);
  const cambio = logo !== null || !tieneMarca(ficha.marca) || JSON.stringify(marca) !== JSON.stringify(inicial(ficha));
  const firma = firmaDe({ ...marca, usuario: marca.usuario.trim().replace(/^@/, ""), nombre: marca.nombre.trim() }, "instagram", marca.idioma);

  function elegirDiseno(id: string) {
    const nuevo = disenos.find((d) => d.id === id);
    const sirve = efectosDe(nuevo).some((e) => e.id === marca.efecto);
    cambiar({ plantilla: id, variante: "auto", ...(sirve ? {} : { efecto: "auto" }) });
  }

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    let r = await guardarMarca(marca);
    const aplicar = ({ usuario }: { usuario: Ficha }) => {
      alGuardar(usuario);
      fijarMarca(usuario.marca);
      setMarca(inicial(usuario)); // tal como quedó guardada («@Mi.Cuenta» → «mi.cuenta»)
    };
    if (r.ok) aplicar(r.valor);
    if (r.ok && logo !== null) {
      r = await (logo === "quitar" ? quitarLogo() : subirLogo(logo));
      if (r.ok) {
        aplicar(r.valor);
        setLogo(null);
      }
    }
    setGuardando(false);
    if (!r.ok) return setAviso({ ok: false, texto: r.error });
    setAviso({ ok: true, texto: "Guardado. Tu próxima pieza ya arranca con tu marca." });
  }

  return (
    <form className="mc-marca" onSubmit={guardar}>
      <Tarjeta titulo="Tu firma" bajada="Sale en la imagen (al final del carrusel o al pie del póster) y en el texto para publicar.">
        <div className="mc-form">
          <LogoMarca
            guardado={marca.logo ? urlLogo(marca.logo) : null}
            cambio={logo}
            nombre={marca.nombre.trim()}
            usuario={marca.usuario.trim().replace(/^@/, "")}
            onCambiar={(c) => {
              setAviso(null);
              setLogo(c);
            }}
          />
          <div className="mc-fila">
            <label className="mc-campo">
              Nombre de tu marca
              <input value={marca.nombre} maxLength={60} placeholder="Como quieres que te conozcan" autoComplete="organization"
                onChange={(e) => cambiar({ nombre: e.currentTarget.value })} />
            </label>
            <label className="mc-campo">
              Usuario de Instagram
              <input value={marca.usuario} maxLength={120} placeholder="@tu_usuario" autoCapitalize="none" autoComplete="off" spellCheck={false}
                onChange={(e) => cambiar({ usuario: e.currentTarget.value })} />
            </label>
          </div>
          <label className="mc-casilla">
            <input type="checkbox" checked={marca.en_imagen !== "no"} onChange={(e) => cambiar({ en_imagen: e.currentTarget.checked ? "si" : "no" })} />
            <span>Poner mi firma dentro de la imagen</span>
          </label>
          {firma && (
            <div className="mc-firma" aria-live="polite">
              <small className="mc-nota">En el texto para publicar</small>
              {firma}
            </div>
          )}
        </div>
      </Tarjeta>

      <Tarjeta titulo="Tu estilo" bajada="Cada pieza nueva arranca así. Después puedes cambiar lo que quieras en cada una.">
        <div className="mc-form">
          <fieldset className="mc-grupo">
            <legend>Diseño</legend>
            <div className="plantillas plantillas-mosaico">
              {[{ id: "auto", descripcion: "Lo elegimos según tu documento" }, ...disenos].map((d) => (
                <label key={d.id} className={marca.plantilla === d.id ? "plantilla plantilla-elegida" : "plantilla"} title={descripcionCorta(d.descripcion)}>
                  <input type="radio" name="marca-diseno" checked={marca.plantilla === d.id} onChange={() => elegirDiseno(d.id)} />
                  <span className={d.id === "auto" ? "plantilla-muestra plantilla-auto" : "plantilla-muestra"} aria-hidden="true">
                    {d.id === "auto" ? "✦" : <img src={`/plantillas/${d.id}/template.svg`} alt="" loading="lazy" />}
                  </span>
                  <span className="plantilla-nombre">{d.id === "auto" ? "Automática" : nombrePlantilla(d.id)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <SubmenuPlantilla
            plantilla={diseno && { ...diseno, composiciones: [] }}
            variante={marca.variante}
            composicion="auto"
            nombre="marca-variante"
            onCambiar={(p) => p.variante !== undefined && cambiar({ variante: p.variante })}
          />
          <fieldset className="mc-grupo submenu-plantilla">
            <legend>Tamaño de letra</legend>
            <div className="tamanos-letra">
              {TAMANOS.map((t) => (
                <label key={t.id} className={marca.tamano_letra === t.id ? "tamano-letra segmento segmento-activo" : "tamano-letra segmento"}>
                  <input type="radio" name="marca-tamano" checked={marca.tamano_letra === t.id} onChange={() => cambiar({ tamano_letra: t.id })} />
                  <span className={`tamano-letra-muestra tamano-letra-muestra--${t.id}`} aria-hidden="true">Aa</span>
                  <span className="tamano-letra-nombre">{t.nombre}</span>
                  <span className="tamano-letra-ayuda">{t.ayuda}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <LetrasConEfecto
            nombre="marca-efecto"
            efecto={marca.efecto}
            opciones={efectosDe(diseno)}
            ayuda="El efecto de los títulos. «Automático» prueba uno distinto en cada pieza."
            onCambiar={(p) => p.efecto && cambiar({ efecto: p.efecto })}
          />
          <fieldset className="mc-grupo">
            <legend>Idioma de tus piezas</legend>
            <div className="segmentos">
              {IDIOMAS.map(([id, nombre]) => (
                <label key={id} className={marca.idioma === id ? "segmento segmento-activo" : "segmento"}>
                  <input type="radio" name="marca-idioma" checked={marca.idioma === id} onChange={() => cambiar({ idioma: id })} />
                  {nombre}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </Tarjeta>

      <div className="mc-marca-guardar">
        <AvisoForm aviso={aviso} />
        <div className="mc-acciones">
          <button type="submit" className="boton boton--principal" disabled={!cambio || guardando} aria-busy={guardando}>
            {guardando ? "Guardando…" : "Guardar mi marca"}
          </button>
          {aviso?.ok && (
            <button type="button" className="boton boton--secundaria" onClick={alCrear}>
              Crear una pieza
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
