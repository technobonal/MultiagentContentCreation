// AvisoVersion.tsx — Cartel «Hay una versión nueva de la app» (ver lib/version.ts).
// Revisa al abrir la app y al volver a la pestaña (como mucho cada 20 s): es cuando una pestaña vieja se reusa.
import { useEffect, useState } from "react";
import { actualizarPagina, escucharVersion, estadoVersion, revisarVersion, type EstadoVersion } from "../lib/version.ts";

const INTERVALO_MS = 20_000;

export function AvisoVersion() {
  const [estado, setEstado] = useState<EstadoVersion>(estadoVersion());

  useEffect(() => {
    const dejar = escucharVersion(setEstado);
    let ultima = 0;
    const revisar = () => {
      if (document.visibilityState !== "visible" || Date.now() - ultima < INTERVALO_MS) return;
      ultima = Date.now();
      void revisarVersion();
    };
    revisar();
    document.addEventListener("visibilitychange", revisar);
    window.addEventListener("focus", revisar);
    return () => {
      dejar();
      document.removeEventListener("visibilitychange", revisar);
      window.removeEventListener("focus", revisar);
    };
  }, []);

  if (estado === "al_dia") return null;
  return (
    <div className="aviso-version" role="status" aria-live="polite">
      {estado === "actualizando" ? (
        <span>Hay una versión nueva de la app: actualizando…</span>
      ) : (
        <>
          <span>Hay una versión nueva de la app. Guardá lo que estás escribiendo y actualizá.</span>
          <button type="button" className="boton boton--principal boton--chico" onClick={() => actualizarPagina()}>
            Actualizar ahora
          </button>
        </>
      )}
    </div>
  );
}
