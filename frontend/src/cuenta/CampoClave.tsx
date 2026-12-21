/** Campo de contraseña con «Mostrar / Ocultar»; con `nueva`, avisa el mínimo y el navegador ofrece generar una. */
import { useState } from "react";
import { CLAVE_MIN } from "./sesion";

interface Props {
  etiqueta: string;
  valor: string;
  alCambiar: (valor: string) => void;
  nueva: boolean;
}

export function CampoClave({ etiqueta, valor, alCambiar, nueva }: Props) {
  const [ver, setVer] = useState(false);
  return (
    <label className="ingreso-campo">
      {etiqueta}
      <span className="ingreso-clave">
        <input
          type={ver ? "text" : "password"}
          value={valor}
          onChange={(e) => alCambiar(e.currentTarget.value)}
          autoComplete={nueva ? "new-password" : "current-password"}
          minLength={nueva ? CLAVE_MIN : undefined}
          required
        />
        <button type="button" className="boton boton--sutil boton--chico" aria-pressed={ver} onClick={() => setVer((v) => !v)}>
          {ver ? "Ocultar" : "Mostrar"}
        </button>
      </span>
      {nueva && <small className="ingreso-ayuda">Al menos {CLAVE_MIN} caracteres.</small>}
    </label>
  );
}
