/** SD4 · Recuperar la contraseña: pedir el enlace por email y, al abrirlo, elegir una nueva (queda adentro). */
import { useState, type FormEvent } from "react";
import { CampoClave } from "./CampoClave";
import { Marca } from "./Marca";
import { pedirRecuperacion, ponerClaveNueva, problemaClaveNueva, problemaEmail, type UsuarioPublico } from "./sesion";

function MensajeError({ error }: { error: string | null }) {
  return error ? (
    <p className="ingreso-error" role="alert">
      {error}
    </p>
  ) : null;
}

export function PedirEnlace({ emailInicial, alVolver }: { emailInicial: string; alVolver: () => void }) {
  const [email, setEmail] = useState(emailInicial);
  const [enviando, setEnviando] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const problema = problemaEmail(email);
    if (problema) return setError(problema);
    setEnviando(true);
    setError(null);
    const r = await pedirRecuperacion(email.trim());
    setEnviando(false);
    if (!r.ok) return setError(r.error);
    setEnviado(true);
  }

  return (
    <main className="ingreso">
      <section className="ingreso-tarjeta" aria-labelledby="ingreso-titulo">
        <Marca grande />
        <h1 id="ingreso-titulo">{enviado ? "Revisa tu email" : "Recupera tu contraseña"}</h1>
        {enviado ? (
          <div className="ingreso-form" role="status">
            <p className="ingreso-bajada">
              Si hay una cuenta con <strong>{email.trim()}</strong>, te llega un enlace para elegir una contraseña nueva. Vale 30
              minutos. Si no lo ves, mira en Spam.
            </p>
            <button type="button" className="boton boton--principal boton--grande ingreso-enviar" onClick={alVolver}>
              Volver a entrar
            </button>
            <button type="button" className="boton boton--sutil ingreso-olvido" onClick={() => setEnviado(false)}>
              Usar otro email
            </button>
          </div>
        ) : (
          <>
            <p className="ingreso-bajada">Escribe tu email y te mandamos un enlace para elegir una nueva.</p>
            <form className="ingreso-form" onSubmit={enviar} noValidate>
              <label className="ingreso-campo">
                Email
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.currentTarget.value)}
                  autoComplete="email"
                  inputMode="email"
                  autoFocus
                  required
                />
              </label>
              <MensajeError error={error} />
              <button type="submit" className="boton boton--principal boton--grande ingreso-enviar" aria-busy={enviando} disabled={enviando}>
                {enviando ? "Un momento…" : "Enviarme el enlace"}
              </button>
              <button type="button" className="boton boton--sutil ingreso-olvido" onClick={alVolver}>
                Volver
              </button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

interface PropsClaveNueva {
  codigo: string;
  /** Con usuario: la contraseña cambió y ya está adentro. Sin usuario: salió sin cambiarla. */
  alTerminar: (usuario: UsuarioPublico | null) => void;
}

export function ClaveNueva({ codigo, alTerminar }: PropsClaveNueva) {
  const [clave, setClave] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    const problema = problemaClaveNueva(clave);
    if (problema) return setError(problema);
    setEnviando(true);
    setError(null);
    const r = await ponerClaveNueva(codigo, clave);
    setEnviando(false);
    if (!r.ok) return setError(r.error);
    alTerminar(r.valor.usuario);
  }

  return (
    <main className="ingreso">
      <section className="ingreso-tarjeta" aria-labelledby="ingreso-titulo">
        <Marca grande />
        <h1 id="ingreso-titulo">Elige una contraseña nueva</h1>
        <p className="ingreso-bajada">Al guardarla entras directo, y se cierran las sesiones abiertas en otros equipos.</p>
        <form className="ingreso-form" onSubmit={enviar} noValidate>
          <CampoClave etiqueta="Contraseña nueva" valor={clave} alCambiar={setClave} nueva />
          <MensajeError error={error} />
          <button type="submit" className="boton boton--principal boton--grande ingreso-enviar" aria-busy={enviando} disabled={enviando}>
            {enviando ? "Un momento…" : "Guardar y entrar"}
          </button>
          <button type="button" className="boton boton--sutil ingreso-olvido" onClick={() => alTerminar(null)}>
            Ahora no
          </button>
        </form>
      </section>
    </main>
  );
}
