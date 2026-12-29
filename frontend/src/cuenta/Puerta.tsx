/**
 * SD1d · Puerta de la app: pregunta al servidor quién entró. Con CUENTAS apagado (un solo usuario local) deja pasar
 * sin sesión. Sin sesión muestra el ingreso; con sesión, la app recibe la sesión (usuario, actualizar, salir).
 * Un 401 en cualquier llamada a /api (la sesión venció o la cerraron en otro lado) vuelve al ingreso con un aviso.
 */
import { useEffect, useState, type ReactNode } from "react";
import { ConfirmarEmail } from "./ConfirmarEmail";
import { fijarMarca } from "./marcaPropia.ts";
import { PantallaIngreso } from "./PantallaIngreso";
import { ClaveNueva } from "./RecuperarClave";
import { codigoDeClave, leerSesion, salir, vigilarSesion, type EstadoSesion, type UsuarioPublico } from "./sesion";

export interface SesionApp {
  usuario: UsuarioPublico;
  /** Tras editar el perfil: el menú muestra el nombre nuevo sin recargar. */
  actualizar: (usuario: UsuarioPublico) => void;
  /** Cierra la sesión en el servidor (salvo `yaCerrada`, p. ej. tras eliminar la cuenta) y vuelve al ingreso. */
  salir: (aviso?: string, yaCerrada?: boolean) => void;
}

interface Props {
  children: (sesion: SesionApp | null) => ReactNode;
}

export function Puerta({ children }: Props) {
  const [estado, setEstado] = useState<EstadoSesion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const [codigo, setCodigo] = useState(() => codigoDeClave(window.location.hash)); // llegó desde el email

  useEffect(() => {
    const alCambiar = () => setCodigo(codigoDeClave(window.location.hash));
    window.addEventListener("hashchange", alCambiar);
    return () => window.removeEventListener("hashchange", alCambiar);
  }, []);

  useEffect(() => {
    let vivo = true;
    void leerSesion().then((r) => {
      // Sin respuesta del servidor se entra igual: cada pantalla muestra su propio error de conexión.
      if (vivo) setEstado(r.ok ? r.valor : { usuario: null, cuentas: false, google: false, registro: false });
    });
    const soltar = vigilarSesion(() => {
      setAviso("Tu sesión venció. Entra de nuevo para seguir.");
      setEstado((e) => (e ? { ...e, usuario: null } : e));
    });
    return () => {
      vivo = false;
      soltar();
    };
  }, []);

  if (!estado) return null; // un instante, mientras responde /api/sesion
  if (!estado.cuentas) return <>{children(null)}</>;
  if (codigo) {
    return (
      <ClaveNueva
        codigo={codigo}
        alTerminar={(usuario) => {
          window.history.replaceState(null, "", window.location.pathname); // el código no queda en la barra
          setCodigo(null);
          if (!usuario) return;
          setAviso(null);
          setEstado({ ...estado, usuario });
        }}
      />
    );
  }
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

  if (estado.usuario.sin_confirmar) {
    return (
      <ConfirmarEmail
        email={estado.usuario.email}
        alConfirmar={(usuario) => setEstado({ ...estado, usuario })}
        alSalir={() => void salir().then(() => setEstado({ ...estado, usuario: null }))}
      />
    );
  }

  const sesion: SesionApp = {
    usuario: estado.usuario,
    actualizar: (usuario) => setEstado((e) => (e ? { ...e, usuario } : e)),
    salir: (avisoSalida, yaCerrada = false) => {
      void (yaCerrada ? Promise.resolve() : salir()).then(() => {
        setAviso(avisoSalida ?? null);
        fijarMarca(undefined); // la próxima persona en este navegador no hereda la firma
        setEstado((e) => (e ? { ...e, usuario: null } : e));
      });
    },
  };
  return <>{children(sesion)}</>;
}
