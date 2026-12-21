/**
 * SD1e · Página «Mi cuenta» (estándar SaaS): menú de secciones a la izquierda (chips arriba en el celular) y una
 * sección a la vez: Perfil, Ingreso y seguridad, Plan y facturación (campo abierto) y Privacidad y datos.
 * Cada formulario guarda solo lo suyo y avisa en su lugar (sin saltos de pantalla).
 */
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  cambiarClave,
  cerrarOtrasSesiones,
  editarPerfil,
  eliminarCuenta,
  miembroDesde,
  nombrePais,
  PAISES,
  URL_EXPORTAR,
  verCuenta,
  type Cuenta,
  type Ficha,
  type Idioma,
  type Uso,
  textoUso,
} from "./cuentaApi";
import type { SesionApp } from "./Puerta";
import { CLAVE_MIN, iniciales } from "./sesion";

export type Seccion = "perfil" | "seguridad" | "plan" | "privacidad";

const SECCIONES: [Seccion, string, string][] = [
  ["perfil", "👤", "Perfil"],
  ["seguridad", "🔐", "Ingreso y seguridad"],
  ["plan", "💳", "Plan y facturación"],
  ["privacidad", "🛡", "Privacidad y datos"],
];

interface Props {
  sesion: SesionApp;
  seccion: Seccion;
  alCambiarSeccion: (s: Seccion) => void;
}

/** Aviso de un formulario: éxito (verde) o error (rojo), anunciado al lector de pantalla. */
type Aviso = { ok: boolean; texto: string } | null;

function AvisoForm({ aviso }: { aviso: Aviso }) {
  if (!aviso) return null;
  return (
    <p className={aviso.ok ? "mc-aviso mc-aviso-ok" : "mc-aviso mc-aviso-error"} role={aviso.ok ? "status" : "alert"}>
      {aviso.ok ? "✓ " : ""}
      {aviso.texto}
    </p>
  );
}

function Tarjeta({ titulo, bajada, children, peligro = false }: { titulo: string; bajada?: string; children: ReactNode; peligro?: boolean }) {
  return (
    <section className={peligro ? "mc-tarjeta mc-tarjeta-peligro" : "mc-tarjeta"}>
      <h3>{titulo}</h3>
      {bajada && <p className="mc-bajada">{bajada}</p>}
      {children}
    </section>
  );
}

export function MiCuenta({ sesion, seccion, alCambiarSeccion }: Props) {
  const [cuenta, setCuenta] = useState<Cuenta | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void verCuenta().then((r) => (r.ok ? setCuenta(r.valor) : setError(r.error)));
  }, []);

  function alGuardar(ficha: Ficha) {
    setCuenta((c) => (c ? { ...c, usuario: ficha } : c));
    sesion.actualizar({ ...sesion.usuario, id: ficha.id, email: ficha.email, nombre: ficha.nombre });
  }

  return (
    <div className="mi-cuenta">
      <nav className="mc-nav" aria-label="Secciones de tu cuenta">
        {SECCIONES.map(([id, icono, nombre]) => (
          <button
            key={id}
            type="button"
            className={seccion === id ? "mc-nav-item mc-nav-activo" : "mc-nav-item"}
            aria-current={seccion === id ? "page" : undefined}
            onClick={() => alCambiarSeccion(id)}
          >
            <span aria-hidden="true">{icono}</span> {nombre}
          </button>
        ))}
      </nav>

      <div className="mc-contenido">
        {error && (
          <p className="mc-aviso mc-aviso-error" role="alert">
            No se pudo cargar tu cuenta: {error}
          </p>
        )}
        {!cuenta && !error && <p className="mc-cargando">Cargando tu cuenta…</p>}
        {cuenta && seccion === "perfil" && <Perfil ficha={cuenta.usuario} alGuardar={alGuardar} />}
        {cuenta && seccion === "seguridad" && <Seguridad ficha={cuenta.usuario} alGuardar={alGuardar} />}
        {cuenta && seccion === "plan" && <Plan cuenta={cuenta} />}
        {cuenta && seccion === "privacidad" && <Privacidad ficha={cuenta.usuario} sesion={sesion} />}
      </div>
    </div>
  );
}

function Perfil({ ficha, alGuardar }: { ficha: Ficha; alGuardar: (f: Ficha) => void }) {
  const [nombre, setNombre] = useState(ficha.nombre);
  const [idioma, setIdioma] = useState<Idioma>(ficha.idioma);
  const [pais, setPais] = useState(ficha.pais);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState<Aviso>(null);
  const cambio = nombre.trim() !== ficha.nombre || idioma !== ficha.idioma || pais !== ficha.pais;
  const paises = ficha.pais && !PAISES.includes(ficha.pais) ? [...PAISES, ficha.pais] : PAISES;

  async function guardar(e: FormEvent) {
    e.preventDefault();
    setGuardando(true);
    const r = await editarPerfil({ nombre: nombre.trim(), idioma, pais });
    setGuardando(false);
    if (!r.ok) return setAviso({ ok: false, texto: r.error });
    alGuardar(r.valor.usuario);
    setAviso({ ok: true, texto: "Guardado." });
  }

  return (
    <>
      <div className="mc-identidad">
        <span className="mc-avatar" aria-hidden="true">
          {iniciales(ficha.nombre, ficha.email)}
        </span>
        <div>
          <p className="mc-identidad-nombre">{ficha.nombre}</p>
          <p className="mc-identidad-meta">
            {ficha.email} · {miembroDesde(ficha.creado, ficha.idioma)}
          </p>
        </div>
      </div>

      <Tarjeta titulo="Perfil" bajada="Cómo te ves en Fidalia. Solo lo ves vos.">
        <form className="mc-form" onSubmit={guardar} onChange={() => setAviso(null)}>
          <label className="mc-campo">
            Nombre
            <input value={nombre} maxLength={80} onChange={(e) => setNombre(e.currentTarget.value)} autoComplete="name" />
          </label>
          <div className="mc-fila">
            <label className="mc-campo">
              Idioma
              <select value={idioma} onChange={(e) => setIdioma(e.currentTarget.value as Idioma)}>
                <option value="es">Español</option>
                <option value="pt-BR">Português (Brasil)</option>
              </select>
            </label>
            <label className="mc-campo">
              País
              <select value={pais} onChange={(e) => setPais(e.currentTarget.value)} autoComplete="country">
                <option value="">Elegí tu país</option>
                {paises.map((c) => (
                  <option key={c} value={c}>
                    {nombrePais(c, idioma)}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <AvisoForm aviso={aviso} />
          <div className="mc-acciones">
            <button type="submit" className="boton boton--principal" disabled={!cambio || guardando} aria-busy={guardando}>
              {guardando ? "Guardando…" : "Guardar cambios"}
            </button>
          </div>
        </form>
      </Tarjeta>
    </>
  );
}

function Seguridad({ ficha, alGuardar }: { ficha: Ficha; alGuardar: (f: Ficha) => void }) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [avisoClave, setAvisoClave] = useState<Aviso>(null);
  const [avisoSesiones, setAvisoSesiones] = useState<Aviso>(null);
  const [ocupado, setOcupado] = useState<"clave" | "sesiones" | null>(null);

  async function guardarClave(e: FormEvent) {
    e.preventDefault();
    if (nueva.length < CLAVE_MIN) return setAvisoClave({ ok: false, texto: `La contraseña necesita al menos ${CLAVE_MIN} caracteres.` });
    setOcupado("clave");
    const r = await cambiarClave(actual, nueva);
    setOcupado(null);
    if (!r.ok) return setAvisoClave({ ok: false, texto: r.error });
    alGuardar(r.valor.usuario);
    setActual("");
    setNueva("");
    setAvisoClave({ ok: true, texto: ficha.tiene_clave ? "Contraseña cambiada." : "Contraseña creada: ya podés entrar también con tu email." });
  }

  async function cerrarOtras() {
    setOcupado("sesiones");
    const r = await cerrarOtrasSesiones();
    setOcupado(null);
    if (!r.ok) return setAvisoSesiones({ ok: false, texto: r.error });
    const n = r.valor.cerradas;
    setAvisoSesiones({ ok: true, texto: n === 0 ? "No había otras sesiones abiertas." : `Cerramos ${n} ${n === 1 ? "sesión" : "sesiones"}.` });
  }

  return (
    <>
      <Tarjeta titulo="Email" bajada="Es tu identidad en Fidalia y la llave para entrar con Google.">
        <div className="mc-dato">
          <span className="mc-dato-valor">{ficha.email}</span>
          {ficha.verificado ? (
            <span className="mc-chip mc-chip-ok">✓ Verificado</span>
          ) : (
            <span className="mc-chip mc-chip-pendiente">Sin verificar</span>
          )}
        </div>
        {!ficha.verificado && (
          <p className="mc-nota">Entrá una vez con Google con este email para verificarlo.</p>
        )}
      </Tarjeta>

      <Tarjeta titulo="Formas de entrar">
        <ul className="mc-metodos">
          <li>
            <span className="mc-metodo-nombre">Google</span>
            <span className="mc-nota">Disponible con {ficha.email}</span>
          </li>
          <li>
            <span className="mc-metodo-nombre">Email y contraseña</span>
            {ficha.tiene_clave ? (
              <span className="mc-chip mc-chip-ok">Activa</span>
            ) : (
              <span className="mc-chip">Sin contraseña</span>
            )}
          </li>
        </ul>
      </Tarjeta>

      <Tarjeta
        titulo={ficha.tiene_clave ? "Cambiar contraseña" : "Crear contraseña"}
        bajada={ficha.tiene_clave ? undefined : "Hoy entrás solo con Google. Con una contraseña podés entrar también sin Google."}
      >
        <form className="mc-form" onSubmit={guardarClave} onChange={() => setAvisoClave(null)}>
          {/* El email oculto ayuda al gestor de contraseñas del navegador a guardar la clave con su cuenta. */}
          <input type="email" value={ficha.email} autoComplete="username" readOnly hidden />
          {ficha.tiene_clave && (
            <label className="mc-campo">
              Contraseña actual
              <input type="password" value={actual} onChange={(e) => setActual(e.currentTarget.value)} autoComplete="current-password" />
            </label>
          )}
          <label className="mc-campo">
            Contraseña nueva
            <input type="password" value={nueva} onChange={(e) => setNueva(e.currentTarget.value)} autoComplete="new-password" minLength={CLAVE_MIN} />
            <small className="mc-nota">Al menos {CLAVE_MIN} caracteres.</small>
          </label>
          <AvisoForm aviso={avisoClave} />
          <div className="mc-acciones">
            <button
              type="submit"
              className="boton boton--principal"
              disabled={!nueva || (ficha.tiene_clave && !actual) || ocupado !== null}
              aria-busy={ocupado === "clave"}
            >
              {ficha.tiene_clave ? "Cambiar contraseña" : "Crear contraseña"}
            </button>
          </div>
        </form>
      </Tarjeta>

      <Tarjeta titulo="Sesiones" bajada="¿Entraste en una computadora ajena o perdiste el celular? Cerrá todas las demás sesiones; esta sigue abierta.">
        <AvisoForm aviso={avisoSesiones} />
        <div className="mc-acciones">
          <button type="button" className="boton boton--secundaria" onClick={cerrarOtras} disabled={ocupado !== null} aria-busy={ocupado === "sesiones"}>
            Cerrar sesión en los otros dispositivos
          </button>
        </div>
      </Tarjeta>
    </>
  );
}

function Plan({ cuenta }: { cuenta: Cuenta }) {
  const plan = cuenta.cobro.plan === "beta" ? "Beta gratuita" : cuenta.cobro.plan;
  return (
    <>
      <Tarjeta titulo="Tu plan">
        <div className="mc-plan">
          <div>
            <p className="mc-plan-nombre">{plan}</p>
            <p className="mc-nota">Acceso completo mientras Fidalia está en beta.</p>
          </div>
          <span className="mc-chip mc-chip-aurora">Activo</span>
        </div>
        {cuenta.cobro.uso && <MedidorUso uso={cuenta.cobro.uso} />}
      </Tarjeta>

      <Tarjeta titulo="Facturación" bajada="Pronto vas a poder elegir un plan y pagar desde aquí.">
        <ul className="mc-proximo">
          <li>Planes mensuales y anuales</li>
          <li>Medio de pago (tarjeta o MercadoPago), guardado por el procesador de pagos, nunca por Fidalia</li>
          <li>Datos de facturación (CUIT, CPF o CNPJ) y tus facturas</li>
        </ul>
        <div className="mc-acciones">
          <button type="button" className="boton boton--secundaria" disabled>
            Agregar medio de pago
          </button>
          <span className="mc-chip">Próximamente</span>
        </div>
      </Tarjeta>
    </>
  );
}

/** Barra de uso del cupo: aurora mientras queda, rojo suave al llegar al tope. */
function MedidorUso({ uso }: { uso: Uso }) {
  const { titulo, detalle } = textoUso(uso);
  const lleno = uso.cupo > 0 && uso.usados >= uso.cupo;
  return (
    <div className="mc-uso">
      <p className="mc-uso-titulo">{titulo}</p>
      {uso.cupo > 0 && (
        <div
          className={lleno ? "mc-uso-barra mc-uso-lleno" : "mc-uso-barra"}
          role="meter"
          aria-valuemin={0}
          aria-valuemax={uso.cupo}
          aria-valuenow={uso.usados}
          aria-label="Carruseles usados en las últimas 24 horas"
        >
          <span style={{ width: `${Math.min(100, (uso.usados / uso.cupo) * 100)}%` }} />
        </div>
      )}
      {detalle && <p className="mc-nota">{detalle}</p>}
    </div>
  );
}

function Privacidad({ ficha, sesion }: { ficha: Ficha; sesion: SesionApp }) {
  const [confirmar, setConfirmar] = useState("");
  const [aviso, setAviso] = useState<Aviso>(null);
  const [borrando, setBorrando] = useState(false);
  const coincide = confirmar.trim().toLowerCase() === ficha.email;

  async function eliminar(e: FormEvent) {
    e.preventDefault();
    if (!coincide) return;
    setBorrando(true);
    const r = await eliminarCuenta(confirmar.trim());
    setBorrando(false);
    if (!r.ok) return setAviso({ ok: false, texto: r.error });
    sesion.salir("Tu cuenta fue eliminada. Gracias por haber usado Fidalia.", true);
  }

  return (
    <>
      <Tarjeta titulo="Tus datos" bajada="Descargá una copia de tu perfil, tus métricas y tus rechazos en un archivo JSON.">
        <div className="mc-acciones">
          <a className="boton boton--secundaria" href={URL_EXPORTAR} download>
            ⬇ Descargar mis datos
          </a>
        </div>
      </Tarjeta>

      <Tarjeta
        titulo="Eliminar cuenta"
        bajada="Se borra todo lo tuyo: tu cuenta, tus carruseles, pósters y videos, tus métricas y lo que subiste. No se puede deshacer: descargá antes lo que quieras guardar."
        peligro
      >
        <form className="mc-form" onSubmit={eliminar} onChange={() => setAviso(null)}>
          <label className="mc-campo">
            Para confirmar, escribí tu email: <strong>{ficha.email}</strong>
            <input value={confirmar} onChange={(e) => setConfirmar(e.currentTarget.value)} autoComplete="off" spellCheck={false} />
          </label>
          <AvisoForm aviso={aviso} />
          <div className="mc-acciones">
            <button type="submit" className="boton boton--peligro" disabled={!coincide || borrando} aria-busy={borrando}>
              Eliminar mi cuenta
            </button>
          </div>
        </form>
      </Tarjeta>
    </>
  );
}
