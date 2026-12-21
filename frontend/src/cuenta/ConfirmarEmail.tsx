/** Confirmar el email al crear la cuenta: seis números que llegan por email. Al completar el sexto se envía solo. */
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Marca } from "./Marca";
import { confirmarEmail, limpiarCodigo, reenviarCodigo, type UsuarioPublico } from "./sesion";

const ESPERA_SEG = 60; // igual que RECUPERAR_PAUSA_SEG en backend/app/cuentas

interface Props {
  email: string;
  alConfirmar: (usuario: UsuarioPublico) => void;
  alSalir: () => void;
}

export function ConfirmarEmail({ email, alConfirmar, alSalir }: Props) {
  const [codigo, setCodigo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [espera, setEspera] = useState(ESPERA_SEG);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const campo = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (espera <= 0) return;
    const reloj = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(reloj);
  }, [espera]);

  async function confirmar(numeros: string) {
    if (enviando) return;
    if (numeros.length < 6) return setError("Escribí los 6 números del código.");
    setEnviando(true);
    setError(null);
    setAviso(null);
    const r = await confirmarEmail(numeros);
    setEnviando(false);
    if (r.ok) return alConfirmar(r.valor.usuario);
    setError(r.error);
    setCodigo("");
    campo.current?.focus();
  }

  function escribir(texto: string) {
    const numeros = limpiarCodigo(texto);
    setCodigo(numeros);
    if (numeros.length === 6 && codigo.length < 6) void confirmar(numeros);
  }

  async function reenviar() {
    setError(null);
    setAviso(null);
    setEspera(ESPERA_SEG); // también si falla: el servidor cuenta el pedido igual
    const r = await reenviarCodigo();
    if (!r.ok) return setError(r.error);
    setCodigo("");
    setAviso("Te mandamos un código nuevo. El anterior ya no sirve.");
    campo.current?.focus();
  }

  return (
    <main className="ingreso">
      <section className="ingreso-tarjeta" aria-labelledby="ingreso-titulo">
        <Marca grande />
        <h1 id="ingreso-titulo">Confirmá tu email</h1>
        <p className="ingreso-bajada">
          Escribí el código de 6 números que mandamos a <strong>{email}</strong>. Si no lo ves, mirá en Spam.
        </p>
        <form
          className="ingreso-form"
          noValidate
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            void confirmar(codigo);
          }}
        >
          <label className="ingreso-campo">
            Código
            <input
              ref={campo}
              className="ingreso-codigo"
              value={codigo}
              onChange={(e) => escribir(e.currentTarget.value)}
              inputMode="numeric"
              autoComplete="one-time-code"
              readOnly={enviando}
              autoFocus
              required
            />
          </label>
          {error && (
            <p className="ingreso-error" role="alert">
              {error}
            </p>
          )}
          {aviso && (
            <p className="ingreso-aviso" role="status">
              {aviso}
            </p>
          )}
          <button type="submit" className="boton boton--principal boton--grande ingreso-enviar" aria-busy={enviando} disabled={enviando}>
            {enviando ? "Un momento…" : "Confirmar y entrar"}
          </button>
          <button type="button" className="boton boton--sutil ingreso-olvido" disabled={espera > 0} onClick={() => void reenviar()}>
            {espera > 0 ? `Enviar otro código en ${espera} s` : "Enviar otro código"}
          </button>
          <button type="button" className="boton boton--sutil ingreso-olvido" onClick={alSalir}>
            Usar otro email
          </button>
        </form>
      </section>
    </main>
  );
}
