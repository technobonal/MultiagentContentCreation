/**
 * CorregirTexto.tsx — «Corregir texto»: en una pieza ya aprobada, cambiar una frase sin rehacerla.
 *
 * Se guarda al instante y no pasa por el revisor (pedido de Frank: el cliente no espera); se dice claro que ese texto
 * no se comprobó, y el sello deja de contar la frase cambiada (`ajustesRun.ts`). Los borradores de varios slides se
 * guardan juntos con un solo toque.
 */
import { useState } from "react";
import type { Estado } from "../timeline/types.ts";
import { estadoConTextos } from "./ajustesRun.ts";
import {
  camposEditables, camposModificados, claveCampo, nombreDeCampoVisible, textoActual, type Borradores, type EdicionEnviada,
} from "./aprobacion.ts";
import { nombreUnidad } from "./fase.ts";

export function CorregirTexto({
  aprobado, corregidos, slide, onVerSlide, onGuardar, delReel,
}: {
  /** El estado tal como se aprobó, sin correcciones: así se puede volver al texto original. */
  aprobado: Estado;
  corregidos: readonly EdicionEnviada[];
  /** Slide que la persona está mirando, o null. */
  slide: number | null;
  onVerSlide: (slide: number) => void;
  onGuardar: (textos: readonly EdicionEnviada[]) => Promise<string | null>;
  /** RV6 · Con el Reel a la vista: solo las frases que se leen en él, todas juntas y con el nombre de su escena. */
  delReel?: { readonly campos: readonly { slide: number; campo: string; nombre: string }[]; readonly pieza: "póster" | "carrusel" | null /* null = «Reel» solo: no hay otra pieza que cambie */ };
}) {
  const [borradores, setBorradores] = useState<Borradores>({});
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  const actual = estadoConTextos(aprobado, { textos: corregidos });
  const todos = camposEditables(actual);
  const campos = delReel
    ? delReel.campos.flatMap((d) => todos.filter((c) => c.slide === d.slide && c.campo === d.campo).map((c) => ({ ...c, nombre: d.nombre })))
    : todos.map((c) => ({ ...c, nombre: nombreDeCampoVisible(c.campo) }));
  const slides = [...new Set(campos.map((c) => c.slide))];
  if (slides.length === 0) return null;
  const elegido = slide !== null && slides.includes(slide) ? slide : slides[0]!;
  const cambios = camposModificados(actual, borradores);
  const vacio = cambios.some((c) => textoActual(borradores, c).trim() === "");

  const escribir = (clave: string, texto: string) => {
    setAviso(null);
    setBorradores((previos) => ({ ...previos, [clave]: texto }));
  };

  async function guardar() {
    setGuardando(true);
    setAviso(null);
    const error = await onGuardar(
      cambios.map((c) => ({ slide: c.slide, campo: c.campo, texto: textoActual(borradores, c).trim() })),
    );
    setGuardando(false);
    if (error === null) setBorradores({});
    setAviso(error === null ? { ok: true, texto: delReel ? (delReel.pieza ? `Listo: tu Reel y tu ${delReel.pieza} ya tienen el texto nuevo.` : "Listo: tu Reel ya tiene el texto nuevo.") : "Listo: tu pieza y la descarga ya tienen el texto nuevo." } : { ok: false, texto: error });
  }

  return (
    <details className="mas-opciones corregir-texto">
      <summary>
        <span className="mas-opciones-titulo">✎ Corregir texto</span>
        <span className="mas-opciones-resumen">
          {corregidos.length === 0 ? "¿Viste un error?" : `${corregidos.length} ${corregidos.length === 1 ? "cambio" : "cambios"}`}
        </span>
      </summary>
      <div className="submenu-plantilla">
        <div className="submenu-fila">
          <p className="submenu-ayuda">
            {delReel
              ? `Cambia la frase y guarda: el Reel queda con ella${delReel.pieza ? `, y también cambia en tu ${delReel.pieza}` : ""}.`
              : "Cambia la frase y guarda: se aplica al instante. El diseño y las fotos no se tocan."}
          </p>
          {!delReel && slides.length > 1 && (
            <div className="segmentos" role="group" aria-label="Qué slide corregir">
              {slides.map((n) => (
                <button
                  key={n}
                  type="button"
                  className={n === elegido ? "segmento segmento-activo" : "segmento"}
                  aria-pressed={n === elegido}
                  aria-label={`${nombreUnidad(aprobado)} ${n}`}
                  onClick={() => onVerSlide(n)}
                >
                  {n}
                  {cambios.some((c) => c.slide === n) && <span aria-label="con cambios sin guardar"> •</span>}
                </button>
              ))}
            </div>
          )}
        </div>
        {campos.filter((c) => delReel || c.slide === elegido).map((c) => {
          const clave = claveCampo(c.slide, c.campo);
          const original = aprobado.lienzo.textos[c.slide]?.[c.campo] ?? "";
          const texto = textoActual(borradores, c);
          return (
            <div key={clave}>
              <label className="panel-aprobacion-campo">
                {c.nombre}
                <textarea
                  rows={Math.max(1, Math.ceil(texto.length / 26))}
                  maxLength={400}
                  value={texto}
                  disabled={guardando}
                  onChange={(e) => escribir(clave, e.currentTarget.value)}
                />
              </label>
              {texto.trim() !== original && (
                <button type="button" className="boton boton--sutil boton--chico" disabled={guardando} onClick={() => escribir(clave, original)}>
                  ↩ Volver al texto original
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          className={`boton ${cambios.length > 0 ? "boton--principal" : "boton--secundaria"}`}
          disabled={guardando || cambios.length === 0 || vacio}
          onClick={() => void guardar()}
        >
          {guardando ? "Guardando…" : cambios.length > 1 ? `Guardar ${cambios.length} cambios` : "Guardar cambio"}
        </button>
        <p className="submenu-ayuda">
          {vacio ? "Un texto no puede quedar vacío." : "Nadie compara lo que escribas aquí con tu documento, y el sello deja de contar la frase que cambies. Revísala antes de publicar."}
        </p>
        {aviso && <p role={aviso.ok ? "status" : "alert"} className={aviso.ok ? "submenu-ayuda" : "retocar-error"}>{aviso.texto}</p>}
      </div>
    </details>
  );
}
