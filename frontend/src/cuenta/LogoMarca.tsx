/**
 * E4-2 · El logo de la marca, con la firma tal como se verá: un círculo (se toca o se le suelta una imagen), el nombre
 * y el @usuario al lado. La imagen elegida se muestra al instante y se sube al guardar la marca.
 */
import { useEffect, useRef, useState, type DragEvent } from "react";

/** null: sin cambios · File: subir este · "quitar": sacar el guardado. */
export type CambioLogo = File | "quitar" | null;

const MAX_MB = 2; // igual que LOGO_MAX_BYTES en backend/app/cuentas/logo.py

export const motivoLogo = (f: Pick<File, "type" | "size">): string | null => {
  if (f.type !== "image/png" && f.type !== "image/jpeg") return "El logo tiene que ser una imagen JPG o PNG.";
  return f.size > MAX_MB * 1024 * 1024 ? `El logo puede pesar hasta ${MAX_MB} MB.` : null;
};

export function LogoMarca({ guardado, cambio, nombre, usuario, onCambiar }: {
  guardado: string | null; // dirección del que ya está en su cuenta
  cambio: CambioLogo;
  nombre: string;
  usuario: string;
  onCambiar: (c: CambioLogo) => void;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!(cambio instanceof File)) return setLocal(null);
    const url = URL.createObjectURL(cambio);
    setLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [cambio]);
  const visible = local ?? (cambio === "quitar" ? null : guardado);

  function elegir(archivo: File | undefined) {
    if (!archivo) return;
    const motivo = motivoLogo(archivo);
    setError(motivo);
    if (!motivo) onCambiar(archivo);
  }
  const soltar = (e: DragEvent) => {
    e.preventDefault();
    elegir(e.dataTransfer.files[0]);
  };

  return (
    <div className="logo-marca" onDragOver={(e) => e.preventDefault()} onDrop={soltar}>
      <button type="button" className={visible ? "logo-marca-circulo" : "logo-marca-circulo logo-marca-vacio"} aria-label={visible ? "Cambiar tu logo" : "Subir tu logo"}
        onClick={() => entrada.current?.click()}>
        {visible ? <img src={visible} alt="Tu logo" className={local ? "logo-marca-local" : undefined} /> : <span aria-hidden="true">+</span>}
      </button>
      <div className="logo-marca-datos">
        <p className="logo-marca-nombre">{nombre || "Tu marca"}</p>
        <p className="logo-marca-usuario">{usuario ? `@${usuario}` : "@tu_usuario"}</p>
        <div className="logo-marca-acciones">
          <button type="button" className="boton boton--secundaria boton--chico" onClick={() => entrada.current?.click()}>
            {visible ? "Cambiar logo" : "Subir logo"}
          </button>
          {visible && (
            <button type="button" className="boton boton--sutil boton--chico" onClick={() => onCambiar(guardado ? "quitar" : null)}>Quitar</button>
          )}
        </div>
        <p className="mc-nota" role={error ? "alert" : undefined}>
          {error ?? (local ? "Al guardar lo dejamos en un círculo, con el fondo que mejor lo destaca." : `JPG o PNG, hasta ${MAX_MB} MB. Si tiene fondo transparente, mejor.`)}
        </p>
      </div>
      <input ref={entrada} type="file" accept="image/png,image/jpeg" hidden
        onChange={(e) => {
          elegir(e.currentTarget.files?.[0]);
          e.currentTarget.value = ""; // para poder elegir el mismo otra vez
        }} />
    </div>
  );
}
