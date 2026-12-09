/**
 * SD1d · Puerta de la app: pregunta al servidor quién entró. Con CUENTAS apagado (un solo usuario local) deja pasar
 * sin menú. Sin sesión muestra el ingreso; con sesión, la app con el menú de cuenta. Un 401 en cualquier llamada a
 * /api (la sesión venció o la cerraron en otro lado) vuelve al ingreso con un aviso.
 */
import { useEffect, useState, type ReactNode } from "react";
import { PantallaIngreso } from "./PantallaIngreso";
import { iniciales, leerSesion, salir, vigilarSesion, type EstadoSesion, type UsuarioPublico } from "./sesion";

interface Props {
  children: (menu: ReactNode) => ReactNode;
}

export function Puerta({ children }: Props) {
  const [estado, setEstado] = useState<EstadoSesion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    void leerSesion().then((r) => {
      // Sin respuesta del servidor se entra igual: cada pantalla muestra su propio error de conexión.
      if (vivo) setEstado(r.ok ? r.valor : { usuario: null, cuentas: false, google: false, registro: false });
    });
    const soltar = vigilarSesion(() => {
      setAviso("Tu sesión venció. Entrá de nuevo para seguir.");
      setEstado((e) => (e ? { ...e, usuario: null } : e));
    });
    return () => {
      vivo = false;
      soltar();
    };
  }, []);

  if (!estado) return null; // un instante, mientras responde /api/sesion
  if (!estado.cuentas) return <>{children(null)}</>;
  if (!estado.usuario) {
    return (
      <PantallaIngreso
        opciones={estado}
        aviso={aviso}
        alEntrar={(usuario) => {
          setAviso(null);
          setEstado({ ...estado, usuario });
        }}
      />
    );
  }

  async function cerrar() {
    await salir();
    setEstado((e) => (e ? { ...e, usuario: null } : e));
  }
  return <>{children(<MenuCuenta usuario={estado.usuario} alSalir={cerrar} />)}</>;
}

function MenuCuenta({ usuario, alSalir }: { usuario: UsuarioPublico; alSalir: () => void }) {
  return (
    <div className="cuenta">
      <span className="cuenta-avatar" aria-hidden="true">
        {iniciales(usuario.nombre, usuario.email)}
      </span>
      <span className="cuenta-nombre" title={usuario.email}>
        {usuario.nombre || usuario.email}
      </span>
      <button type="button" className="boton boton--sutil boton--chico" onClick={alSalir}>
        Salir
      </button>
    </div>
  );
}
