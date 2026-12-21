/**
 * SD2 · «Almacenamiento OCI» (menú del avatar, solo el administrador): cuánto ocupa la plataforma en la nube, en qué,
 * de quién y cuánto se sube por día, para decidir cuándo escalar. La respuesta va primero; el detalle, debajo.
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  archivos,
  capacidad,
  diaCorto,
  leerAlmacenamiento,
  NOMBRE_TIPO,
  porcentaje,
  tamano,
  type Informe,
  type Nivel,
} from "./almacenamiento";

const ICONO_NIVEL: Record<Nivel, string> = { bien: "✓", planear: "◔", escalar: "⚠" };

export function Almacenamiento() {
  const [informe, setInforme] = useState<Informe | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [midiendo, setMidiendo] = useState(true);

  const cargar = useCallback(async (refrescar: boolean) => {
    setMidiendo(true);
    const r = await leerAlmacenamiento(refrescar);
    setMidiendo(false);
    setError(r.ok ? null : r.error);
    if (r.ok) setInforme(r.valor);
  }, []);
  useEffect(() => void cargar(false), [cargar]);

  return (
    <section className="alm" aria-labelledby="titulo-almacenamiento" aria-busy={midiendo}>
      <header className="alm-cabecera">
        <div>
          <h2 id="titulo-almacenamiento">Almacenamiento OCI</h2>
          <p className="alm-tenue">
            {informe
              ? `Medido a las ${new Date(informe.medido).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" })}`
              : "Cuánto ocupa la plataforma en la nube"}
          </p>
        </div>
        <button type="button" className="boton boton--sutil" disabled={midiendo} onClick={() => void cargar(true)}>
          <span aria-hidden="true">↻</span> {midiendo ? "Midiendo…" : "Actualizar"}
        </button>
      </header>

      {error && (
        <p className="mc-aviso mc-aviso-error" role="alert">
          No se pudo medir el almacenamiento: {error}
        </p>
      )}
      {!informe && !error && <p className="mc-cargando">Midiendo lo que hay en la nube…</p>}
      {informe && <Tablero d={informe} />}
    </section>
  );
}

function Tablero({ d }: { d: Informe }) {
  return (
    <>
      {d.lugar !== "oci" && <p className="mc-aviso mc-aviso-error">La nube está apagada: estos números son del disco del servidor.</p>}
      <Resumen d={d} />
      <div className="alm-dos">
        <PorTipo d={d} />
        <PorDia d={d} />
      </div>
      <PorUsuario d={d} />
      {d.lugar === "oci" && d.en_disco.archivos > 0 && (
        <p className="alm-tenue">
          Aparte, en el disco del servidor: {tamano(d.en_disco.bytes)} en fuentes y fotos subidas ({archivos(d.en_disco.archivos)}).
          Todavía no están en la nube.
        </p>
      )}
    </>
  );
}

function Resumen({ d }: { d: Informe }) {
  const c = capacidad(d);
  const propio = d.limite_bytes > 0 ? Math.min(1, d.total.bytes / d.limite_bytes) : 1;
  return (
    <section className="mc-tarjeta alm-resumen" aria-label="Espacio usado">
      <div className="alm-resumen-fila">
        <p className="alm-hero">
          {tamano(c.usado)} <span>de {tamano(d.limite_bytes)}</span>
        </p>
        <p className={`alm-nivel alm-nivel-${c.nivel}`}>
          <span aria-hidden="true">{ICONO_NIVEL[c.nivel]}</span> {c.titulo}
        </p>
      </div>
      <div
        className={`alm-medidor alm-medidor-${c.nivel}`}
        role="meter"
        aria-label="Espacio usado"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(c.fraccion * 100)}
        aria-valuetext={`${porcentaje(c.usado, d.limite_bytes)} usado`}
      >
        <span className="alm-medidor-propio" style={{ width: `${propio * 100}%` }} />
        <span className="alm-medidor-otros" style={{ width: `${(c.fraccion - propio) * 100}%` }} />
      </div>
      <p className="alm-consejo">
        <strong>{porcentaje(c.usado, d.limite_bytes)} usado.</strong> {c.consejo}
        {d.videos.vencen_dias > 0 && ` Los videos se borran solos a los ${d.videos.vencen_dias} días.`}
      </p>
      {d.otros_proyectos.archivos > 0 && (
        <p className="alm-tenue">
          Incluye {tamano(d.otros_proyectos.bytes)} de tus otros proyectos, que comparten el mismo espacio.
        </p>
      )}

      <dl className="alm-cifras">
        <Cifra nombre="Fidalia ocupa" valor={tamano(d.total.bytes)} detalle={archivos(d.total.archivos)} />
        <Cifra
          nombre="Usuarios registrados"
          valor={d.usuarios.total.toLocaleString("es-AR")}
          detalle={`${d.usuarios.nuevos} en los últimos 30 días`}
        />
        <Cifra
          nombre="Promedio por usuario"
          valor={d.usuarios.total > 0 ? tamano(Math.round(d.total.bytes / d.usuarios.total)) : "—"}
          detalle="sobre el total de Fidalia"
        />
        <Cifra
          nombre="Peso medio de un video"
          valor={d.videos.cantidad > 0 ? tamano(d.videos.bytes_medio) : "—"}
          detalle={`${d.videos.cantidad} ${d.videos.cantidad === 1 ? "video guardado" : "videos guardados"}`}
        />
      </dl>
    </section>
  );
}

function Cifra({ nombre, valor, detalle }: { nombre: string; valor: string; detalle: string }) {
  return (
    <div>
      <dt>{nombre}</dt>
      <dd>
        <strong>{valor}</strong>
        <span>{detalle}</span>
      </dd>
    </div>
  );
}

function Tarjeta({ titulo, bajada, children }: { titulo: string; bajada: string; children: ReactNode }) {
  return (
    <section className="mc-tarjeta">
      <h3>{titulo}</h3>
      <p className="mc-bajada">{bajada}</p>
      {children}
    </section>
  );
}

function PorTipo({ d }: { d: Informe }) {
  const filas = [...d.tipos].sort((a, b) => b.bytes - a.bytes);
  const mayor = Math.max(1, ...filas.map((f) => f.bytes));
  return (
    <Tarjeta titulo="En qué se usa" bajada="Tamaño por tipo de contenido.">
      <ul className="alm-tipos">
        {filas.map((f) => {
          const [icono, nombre] = NOMBRE_TIPO[f.tipo];
          return (
            <li key={f.tipo}>
              <span className="alm-tipo-nombre">
                <span aria-hidden="true">{icono}</span> {nombre}
              </span>
              <strong>{tamano(f.bytes)}</strong>
              <span className="alm-barra" aria-hidden="true">
                <span style={{ width: `${(f.bytes / mayor) * 100}%` }} />
              </span>
              <span className="alm-tenue alm-tipo-detalle">
                {archivos(f.archivos)} · {porcentaje(f.bytes, d.total.bytes)}
              </span>
            </li>
          );
        })}
      </ul>
    </Tarjeta>
  );
}

function PorDia({ d }: { d: Informe }) {
  const [marcado, setMarcado] = useState<number | null>(null);
  const mayor = Math.max(1, ...d.dias.map((x) => x.bytes));
  const conCarga = d.dias.filter((x) => x.archivos > 0);
  const suma = conCarga.reduce((s, x) => ({ bytes: s.bytes + x.bytes, archivos: s.archivos + x.archivos }), { bytes: 0, archivos: 0 });
  const dia = marcado === null ? null : d.dias[marcado];
  const visto = dia ?? suma;
  return (
    <Tarjeta titulo="Cargas por día" bajada="Lo guardado en los últimos 30 días que sigue en la nube.">
      <p className="alm-lectura">
        <strong>{tamano(visto.bytes)}</strong> · {archivos(visto.archivos)} · {dia ? diaCorto(dia.dia) : "30 días"}
      </p>
      <div className="alm-dias" aria-hidden="true" onPointerLeave={() => setMarcado(null)}>
        {d.dias.map((x, i) => (
          <span key={x.dia} className={marcado === i ? "alm-dia alm-dia-activo" : "alm-dia"} onPointerEnter={() => setMarcado(i)} onPointerDown={() => setMarcado(i)}>
            {x.bytes > 0 && <span style={{ height: `${(x.bytes / mayor) * 100}%` }} />}
          </span>
        ))}
      </div>
      <p className="alm-eje alm-tenue" aria-hidden="true">
        <span>{d.dias[0] && diaCorto(d.dias[0].dia)}</span>
        <span>hoy</span>
      </p>
      {conCarga.length > 0 && (
        <details className="alm-tabla-dias">
          <summary>Ver los días en una lista</summary>
          <ul>
            {[...conCarga].reverse().map((x) => (
              <li key={x.dia}>
                <span>{diaCorto(x.dia)}</span>
                <span>{archivos(x.archivos)}</span>
                <strong>{tamano(x.bytes)}</strong>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Tarjeta>
  );
}

function PorUsuario({ d }: { d: Informe }) {
  const { filas, total, sin_cuenta_bytes } = d.usuarios;
  return (
    <Tarjeta titulo="Quién lo usa" bajada={total > filas.length ? `Los ${filas.length} que más ocupan, de ${total} usuarios.` : "Espacio de cada usuario registrado."}>
      <div className="alm-tabla-marco" tabIndex={0} role="group" aria-label="Tabla de usuarios">
        <table className="alm-tabla">
          <thead>
            <tr>
              <th scope="col">Usuario</th>
              <th scope="col">Videos</th>
              <th scope="col">Fotos</th>
              <th scope="col">Textos</th>
              <th scope="col">Total</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.email}>
                <th scope="row">
                  {f.nombre || f.email}
                  {f.nombre && <span className="alm-tenue">{f.email}</span>}
                </th>
                <td>{tamano(f.videos)}</td>
                <td>{tamano(f.fotos)}</td>
                <td>{tamano(f.runs)}</td>
                <td>
                  <strong>{tamano(f.bytes)}</strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {sin_cuenta_bytes > 0 && <p className="alm-tenue">Además, {tamano(sin_cuenta_bytes)} son de cuentas que ya no existen.</p>}
    </Tarjeta>
  );
}
