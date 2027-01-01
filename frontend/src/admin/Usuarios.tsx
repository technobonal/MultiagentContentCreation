/**
 * «Usuarios» (menú del avatar, solo el administrador): cuántas personas se registraron, cómo crece y quién la usa.
 * La respuesta va primero (el total); el detalle, debajo.
 */
import { useCallback, useEffect, useState } from "react";
import { Cifra, Tarjeta } from "./Almacenamiento.tsx";
import { diaCorto, numero } from "./almacenamiento.ts";
import { buscarUsuarios, fechaCorta, leerUsuarios, personas, type ResumenUsuarios } from "./usuarios.ts";

const CON_BUSCADOR = 10; // con más filas que estas aparece el buscador

export function Usuarios() {
  const [datos, setDatos] = useState<ResumenUsuarios | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(true);

  const cargar = useCallback(async () => {
    setCargando(true);
    const r = await leerUsuarios();
    setCargando(false);
    setError(r.ok ? null : r.error);
    if (r.ok) setDatos(r.valor);
  }, []);
  useEffect(() => void cargar(), [cargar]);

  return (
    <section className="alm" aria-labelledby="titulo-usuarios" aria-busy={cargando}>
      <header className="alm-cabecera">
        <h2 id="titulo-usuarios">Usuarios</h2>
        <button type="button" className="boton boton--sutil" disabled={cargando} onClick={() => void cargar()}>
          <span aria-hidden="true">↻</span> {cargando ? "Cargando…" : "Actualizar"}
        </button>
      </header>
      {error && (
        <p className="mc-aviso mc-aviso-error" role="alert">
          No se pudieron cargar los usuarios: {error}
        </p>
      )}
      {!datos && !error && <p className="mc-cargando">Cargando los usuarios…</p>}
      {datos && (
        <>
          <div className="alm-dos">
            <section className="mc-tarjeta alm-limite">
              <h3>Registrados</h3>
              <p className="alm-hero">
                {numero(datos.total)} <span>{datos.total === 1 ? "persona" : "personas"}</span>
              </p>
              <dl className="alm-cifras">
                <Cifra nombre="Nuevos" valor={`+${numero(datos.nuevos_7)}`} detalle="últimos 7 días" />
                <Cifra nombre="Nuevos" valor={`+${numero(datos.nuevos_30)}`} detalle="últimos 30 días" />
                <Cifra nombre="La usan" valor={numero(datos.activos_30)} detalle="crearon algo en 30 días" />
                <Cifra nombre="Sin confirmar" valor={numero(datos.sin_confirmar)} detalle="falta su email" />
              </dl>
            </section>
            <Crecimiento semanas={datos.semanas} />
          </div>
          <Lista datos={datos} />
        </>
      )}
    </section>
  );
}

function Crecimiento({ semanas }: { semanas: ResumenUsuarios["semanas"] }) {
  const [marcada, setMarcada] = useState<number | null>(null);
  const vista = semanas[marcada ?? semanas.length - 1];
  const mayor = Math.max(1, ...semanas.map((s) => s.total));
  return (
    <Tarjeta titulo="Crecimiento" bajada="Personas registradas al cierre de cada semana.">
      {vista && (
        <p className="alm-lectura">
          <strong>{personas(vista.total)}</strong> · {numero(vista.nuevos)} {vista.nuevos === 1 ? "nueva" : "nuevas"} · {marcada === null ? "esta semana" : `semana del ${diaCorto(vista.desde)}`}
        </p>
      )}
      <div className="alm-dias" aria-hidden="true" onPointerLeave={() => setMarcada(null)}>
        {semanas.map((s, i) => (
          <span key={s.desde} className={marcada === i ? "alm-dia alm-dia-activo" : "alm-dia"} onPointerEnter={() => setMarcada(i)} onPointerDown={() => setMarcada(i)}>
            {s.total > 0 && <span style={{ height: `${(s.total / mayor) * 100}%` }} />}
          </span>
        ))}
      </div>
      <p className="alm-eje alm-tenue" aria-hidden="true">
        <span>{semanas[0] && diaCorto(semanas[0].desde)}</span>
        <span>esta semana</span>
      </p>
      <details className="alm-tabla-dias">
        <summary className="boton-mas">Ver las semanas en una lista</summary>
        <ul>
          {[...semanas].reverse().map((s) => (
            <li key={s.desde}>
              <span>{diaCorto(s.desde)}</span>
              <span>+{numero(s.nuevos)}</span>
              <strong>{numero(s.total)}</strong>
            </li>
          ))}
        </ul>
      </details>
    </Tarjeta>
  );
}

function Lista({ datos }: { datos: ResumenUsuarios }) {
  const [texto, setTexto] = useState("");
  const filas = buscarUsuarios(datos.filas, texto);
  return (
    <Tarjeta titulo="Quiénes son" bajada="Los más nuevos primero. Las piezas son los carruseles, pósters y reels terminados.">
      {datos.total > CON_BUSCADOR && (
        <label className="mc-campo usu-buscar">
          Buscar por nombre o email
          <input type="search" value={texto} onChange={(e) => setTexto(e.currentTarget.value)} />
        </label>
      )}
      <div className="alm-tabla-marco" tabIndex={0} role="group" aria-label="Tabla de usuarios">
        <table className="alm-tabla">
          <thead>
            <tr>
              <th scope="col">Usuario</th>
              <th scope="col">Email</th>
              <th scope="col">Registro</th>
              <th scope="col">Piezas</th>
              <th scope="col">Última pieza</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((f) => (
              <tr key={f.email}>
                <th scope="row">
                  {f.nombre || f.email}
                  {f.nombre && <span className="alm-tenue">{f.email}</span>}
                </th>
                <td>
                  <span className={f.verificado ? "mc-chip mc-chip-ok" : "mc-chip mc-chip-pendiente"}>
                    {f.verificado ? "✓ Confirmado" : "Sin confirmar"}
                  </span>
                </td>
                <td>{fechaCorta(f.creado)}</td>
                <td>
                  <strong>{numero(f.piezas)}</strong>
                </td>
                <td>{f.ultima === null ? "Todavía ninguna" : fechaCorta(f.ultima)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filas.length === 0 && <p className="alm-tenue">Nadie coincide con «{texto.trim()}».</p>}
    </Tarjeta>
  );
}
