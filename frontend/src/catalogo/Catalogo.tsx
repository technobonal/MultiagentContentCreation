/**
 * Catalogo.tsx — DS3: todas las piezas de la interfaz en una sola página (#/catalogo), para revisarlas de un vistazo
 * después de tocar un token o una regla. Usa las clases y componentes REALES (no copias): si algo se ve mal acá, se ve
 * mal en la app. No tiene enlace en la interfaz y se carga aparte (lazy), así no pesa en la app.
 */
import type { ReactNode } from "react";
import { EtiquetaGrupo } from "../aprendizaje/EtiquetaGrupo.tsx";
import { Avatar } from "../lienzo/avatares.tsx";
import { IconoInstagram, IconoLinkedin } from "../lienzo/IconosPlataforma.tsx";
import { InformeSemaforo } from "../lienzo/InformeSemaforo.tsx";
import { TarjetaRevisorVista } from "../lienzo/TarjetaRevisorVista.tsx";
import type { TarjetaRevisor } from "../lienzo/revisor.ts";

const ROLES = ["decision", "principal", "secundaria", "peligro", "ayuda", "sutil"] as const;
const ESPACIOS = ["05", "1", "15", "2", "3", "4", "5", "6"] as const;
const LETRAS = ["mini", "chica", "detalle", "base", "cuerpo", "subtitulo", "titulo", "cifra"] as const;
const COLORES = ["fondo", "superficie", "texto", "texto-tenue", "acento", "link", "asesor", "estado-ok", "error"] as const;
const AGENTES = ["estratega", "redactor", "director_arte", "revisor", "humano"] as const;

const tarjeta = (tono: TarjetaRevisor["tono"], titulo: string, cita: string | null): TarjetaRevisor => ({
  clave: tono,
  tono,
  titulo,
  lineas: ["«El ruido se desvanece»", "La fuente lo dice con esas palabras."],
  cita: cita ? { etiqueta: "Fuente", texto: cita } : null,
  slide: null,
  afirmacion: null,
});

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="catalogo-bloque">
      <h2>{titulo}</h2>
      {children}
    </section>
  );
}

export default function Catalogo() {
  return (
    <main className="catalogo">
      <h1>Catálogo de componentes</h1>
      <p className="catalogo-bajada">
        Piezas reales de la interfaz con los tokens de <code>estilos/base.css</code>. Revisar aquí después de cambiar un
        token o una regla de estilo.
      </p>

      <Bloque titulo="Colores">
        <div className="catalogo-fila">
          {COLORES.map((c) => (
            <figure key={c} className="catalogo-color">
              <span style={{ background: `var(--${c})` }} />
              <figcaption>--{c}</figcaption>
            </figure>
          ))}
        </div>
      </Bloque>

      <Bloque titulo="Espaciado">
        {ESPACIOS.map((e) => (
          <div key={e} className="catalogo-espacio">
            <code>--esp-{e}</code>
            <span style={{ width: `var(--esp-${e})` }} />
          </div>
        ))}
      </Bloque>

      <Bloque titulo="Letra">
        {LETRAS.map((l) => (
          <p key={l} className="catalogo-letra" style={{ fontSize: `var(--letra-${l})` }}>
            <code>--letra-{l}</code> Controla cómo vives
          </p>
        ))}
      </Bloque>

      <Bloque titulo="Botones · roles (SPEC §11)">
        {(["", "boton--chico"] as const).map((tamano) => (
          <div key={tamano} className="catalogo-fila">
            {ROLES.map((r) => (
              <button key={r} type="button" className={`boton boton--${r} ${tamano}`}>
                {r}
              </button>
            ))}
          </div>
        ))}
        <div className="catalogo-fila">
          <button type="button" className="boton boton--decision boton--grande">
            Aprobar carrusel
          </button>
          <button type="button" className="boton boton--principal" disabled>
            Deshabilitado
          </button>
          <button type="button" className="boton boton--secundaria" aria-busy="true">
            Trabajando…
          </button>
        </div>
      </Bloque>

      <Bloque titulo="Tarjetas">
        {/* Las tarjetas de Calidad toman su halo dentro de .aprendizaje: el mismo contexto que en la app. */}
        <div className="catalogo-grilla aprendizaje">
          <section className="tarjeta-panel">
            <EtiquetaGrupo grupo="llm" />
            <h3>Tarjeta de panel</h3>
            <p>La superficie de Calidad y del estudio.</p>
          </section>
          <section className="tarjeta-panel heroe" tabIndex={0}>
            <EtiquetaGrupo grupo="operacion" />
            <h3>Cifra principal</h3>
            <p>Con el halo aurora.</p>
          </section>
          <div className="panel-descarga">
            <h3>Descargar para publicar</h3>
            <p>Borde verde: la acción de este momento.</p>
          </div>
        </div>
      </Bloque>

      <Bloque titulo="Etiquetas y chips">
        <div className="catalogo-fila">
          <EtiquetaGrupo grupo="llm" />
          <EtiquetaGrupo grupo="busqueda" />
          <EtiquetaGrupo grupo="mixta" />
          <EtiquetaGrupo grupo="operacion" />
          <button type="button" className="chip-seleccion">
            Chip de selección ✕
          </button>
        </div>
      </Bloque>

      <Bloque titulo="Agentes e íconos">
        <div className="catalogo-fila">
          {AGENTES.map((a) => (
            <Avatar key={a} agente={a} tamano={36} />
          ))}
          <IconoInstagram tamano={28} />
          <IconoLinkedin tamano={28} />
        </div>
      </Bloque>

      <Bloque titulo="Semáforo">
        <div className="catalogo-grilla">
          <InformeSemaforo mensaje={{ listo: true, titulo: "Listo para publicar", detalle: "Sus 9 datos tienen respaldo en tu documento.", pendientes: [] }} avisos={[]} />
          <InformeSemaforo
            mensaje={{ listo: false, titulo: "Te falta 1 arreglo", detalle: "", pendientes: [{ slide: 3, porque: "El título no entra.", otros: 1 }] }}
            avisos={[5]}
            onVer={() => undefined}
          />
        </div>
      </Bloque>

      <Bloque titulo="Tarjeta del revisor">
        <div className="catalogo-grilla">
          {(
            [
              ["ok", "Respaldada", "THE NOISE FADES AWAY"],
              ["aviso", "Parcialmente respaldada", null],
              ["error", "No respaldada", null],
            ] as const
          ).map(([tono, titulo, cita]) => (
            <div key={tono} className="catalogo-revisor">
              <TarjetaRevisorVista tarjeta={tarjeta(tono, titulo, cita)} />
            </div>
          ))}
        </div>
      </Bloque>

      <Bloque titulo="Avisos">
        <p className="aviso-espera" role="status">
          Seguimos trabajando… puede tardar un poco más.
        </p>
        <p className="aviso-run-perdido">Este carrusel ya no está en el servidor.</p>
        <pre role="alert">Error visible: un evento inválido corta el flujo.</pre>
      </Bloque>
    </main>
  );
}
