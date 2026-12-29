/**
 * SD1e · Menú de cuenta (estándar SaaS): el avatar con el nombre abre un desplegable con quién sos, «Mi cuenta»,
 * «Tus métricas», «Plan y facturación» y «Salir» (y «Usuarios» y «Almacenamiento OCI» si administra la plataforma). Se cierra con Escape, al tocar afuera o al elegir.
 * Teclado: flechas arriba/abajo recorren las opciones (patrón «menu button» de WAI-ARIA).
 */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { iniciales, type UsuarioPublico } from "./sesion";

export type Destino = "cuenta" | "marca" | "metricas" | "plan" | "almacenamiento" | "usuarios";

interface Props {
  usuario: UsuarioPublico;
  alIr: (destino: Destino) => void;
  alSalir: () => void;
}

export function MenuCuenta({ usuario, alIr, alSalir }: Props) {
  const [abierto, setAbierto] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const boton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const afuera = (e: PointerEvent) => {
      if (!raiz.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", afuera);
    raiz.current?.querySelector<HTMLElement>("[role=menuitem]")?.focus();
    return () => document.removeEventListener("pointerdown", afuera);
  }, [abierto]);

  function teclas(e: KeyboardEvent) {
    if (e.key === "Escape") {
      setAbierto(false);
      boton.current?.focus();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const items = [...(raiz.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length]?.focus();
  }

  function elegir(accion: () => void) {
    setAbierto(false);
    accion();
  }

  const nombre = usuario.nombre || usuario.email;
  return (
    <div className="cuenta" ref={raiz} onKeyDown={teclas}>
      <button
        ref={boton}
        type="button"
        className="cuenta-perfil"
        aria-haspopup="menu"
        aria-expanded={abierto}
        onClick={() => setAbierto((a) => !a)}
      >
        <span className="cuenta-avatar" aria-hidden="true">
          {iniciales(usuario.nombre, usuario.email)}
        </span>
        <span className="cuenta-nombre">{nombre}</span>
        <span className="cuenta-flecha" aria-hidden="true">
          ▾
        </span>
      </button>

      {abierto && (
        <div className="cuenta-menu" role="menu" aria-label="Tu cuenta">
          <div className="cuenta-menu-quien">
            <strong>{nombre}</strong>
            <span>{usuario.email}</span>
          </div>
          <button type="button" role="menuitem" onClick={() => elegir(() => alIr("cuenta"))}>
            <span aria-hidden="true">👤</span> Mi cuenta
          </button>
          <button type="button" role="menuitem" onClick={() => elegir(() => alIr("marca"))}>
            <span aria-hidden="true">✨</span> Tu marca
          </button>
          <button type="button" role="menuitem" onClick={() => elegir(() => alIr("metricas"))}>
            <span aria-hidden="true">📊</span> Tus métricas
          </button>
          <button type="button" role="menuitem" onClick={() => elegir(() => alIr("plan"))}>
            <span aria-hidden="true">💳</span> Plan y facturación
          </button>
          {usuario.admin && (
            <>
              <hr />
              <button type="button" role="menuitem" onClick={() => elegir(() => alIr("usuarios"))}>
                <span aria-hidden="true">👥</span> Usuarios
              </button>
              <button type="button" role="menuitem" onClick={() => elegir(() => alIr("almacenamiento"))}>
                <span aria-hidden="true">☁️</span> Almacenamiento OCI
              </button>
            </>
          )}
          <hr />
          <button type="button" role="menuitem" className="cuenta-menu-salir" onClick={() => elegir(alSalir)}>
            <span aria-hidden="true">↪</span> Salir
          </button>
        </div>
      )}
    </div>
  );
}
