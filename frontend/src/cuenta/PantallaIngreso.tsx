/**
 * SD1d · Pantalla de ingreso: «Entrar con Google» arriba (un toque), y abajo el email con contraseña en dos modos,
 * «Entrar» y «Crear cuenta». Lo que se ofrece lo dice el servidor (`google`, `registro`); nada se muestra si no anda.
 */
import { useState, type FormEvent } from "react";
import {
  CLAVE_MIN,
  crearCuenta,
  entrar,
  mensajeIngreso,
  problemaFormulario,
  URL_GOOGLE,
  type EstadoSesion,
  type UsuarioPublico,
} from "./sesion";

type Modo = "entrar" | "crear";

interface Props {
  opciones: EstadoSesion;
  alEntrar: (usuario: UsuarioPublico) => void;
  aviso?: string | null; // p. ej. «Tu sesión venció»
}

export function PantallaIngreso({ opciones, alEntrar, aviso }: Props) {
  const [modo, setModo] = useState<Modo>("entrar");
  const [email, setEmail] = useState("");
  const [nombre, setNombre] = useState("");
  const [clave, setClave] = useState("");
  const [verClave, setVerClave] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(() => mensajeIngreso(window.location.search));
  const registro = opciones.registro;

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const problema = problemaFormulario(modo, email, clave);
    if (problema) return setError(problema);
    setEnviando(true);
    setError(null);
    const r = modo === "crear" ? await crearCuenta(email.trim(), nombre.trim(), clave) : await entrar(email.trim(), clave);
    setEnviando(false);
    if (!r.ok) return setError(r.error);
    window.history.replaceState(null, "", window.location.pathname + window.location.hash); // quita ?ingreso=
    alEntrar(r.valor.usuario);
  }

  function cambiarModo(m: Modo) {
    setModo(m);
    setError(null);
  }

  return (
    <main className="ingreso">
      <section className="ingreso-tarjeta" aria-labelledby="ingreso-titulo">
        <p className="ingreso-marca">Lienzo de carruseles</p>
        <h1 id="ingreso-titulo">{modo === "crear" ? "Creá tu cuenta" : "Entrá a tu estudio"}</h1>
        <p className="ingreso-bajada">De una fuente técnica a un carrusel verificado, con tus métricas y tus fuentes.</p>

        {aviso && <p className="ingreso-aviso">{aviso}</p>}

        {opciones.google && (
          <>
            <a className="boton boton--grande ingreso-google" href={URL_GOOGLE}>
              <svg aria-hidden="true" viewBox="0 0 48 48" width="20" height="20">
                <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
                <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3 0 5.8 1.1 7.9 3l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
                <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
                <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
              </svg>
              {modo === "crear" ? "Crear cuenta con Google" : "Entrar con Google"}
            </a>
            <p className="ingreso-separador">
              <span>o con tu email</span>
            </p>
          </>
        )}

        {registro && (
          <div className="ingreso-modos" role="tablist" aria-label="Entrar o crear cuenta">
            {(
              [
                ["entrar", "Entrar"],
                ["crear", "Crear cuenta"],
              ] as const
            ).map(([id, texto]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={modo === id}
                className={modo === id ? "ingreso-modo ingreso-modo-activo" : "ingreso-modo"}
                onClick={() => cambiarModo(id)}
              >
                {texto}
              </button>
            ))}
          </div>
        )}

        <form className="ingreso-form" onSubmit={enviar} noValidate>
          {modo === "crear" && (
            <label className="ingreso-campo">
              Tu nombre
              <input value={nombre} onChange={(e) => setNombre(e.currentTarget.value)} autoComplete="name" />
            </label>
          )}
          <label className="ingreso-campo">
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.currentTarget.value)}
              autoComplete="email"
              inputMode="email"
              required
            />
          </label>
          <label className="ingreso-campo">
            Contraseña
            <span className="ingreso-clave">
              <input
                type={verClave ? "text" : "password"}
                value={clave}
                onChange={(e) => setClave(e.currentTarget.value)}
                autoComplete={modo === "crear" ? "new-password" : "current-password"}
                minLength={modo === "crear" ? CLAVE_MIN : undefined}
                required
              />
              <button
                type="button"
                className="boton boton--sutil boton--chico"
                aria-pressed={verClave}
                onClick={() => setVerClave((v) => !v)}
              >
                {verClave ? "Ocultar" : "Mostrar"}
              </button>
            </span>
            {modo === "crear" && <small className="ingreso-ayuda">Al menos {CLAVE_MIN} caracteres.</small>}
          </label>

          {error && (
            <p className="ingreso-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="boton boton--principal boton--grande ingreso-enviar" aria-busy={enviando} disabled={enviando}>
            {enviando ? "Un momento…" : modo === "crear" ? "Crear cuenta" : "Entrar"}
          </button>
        </form>

        {!registro && <p className="ingreso-pie">¿Sin cuenta? El acceso es por invitación.</p>}
      </section>
    </main>
  );
}
