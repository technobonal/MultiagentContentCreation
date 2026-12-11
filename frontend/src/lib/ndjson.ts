/**
 * ndjson.ts — Pedido POST que responde en NDJSON (una línea JSON por mensaje), leído mientras llega.
 *
 * Lo usan el Director creativo (roles en vivo) y el render del MP4 (progreso). Cualquier falla termina en UN
 * mensaje de error con motivos legibles: rechazo del servidor (JSON con `motivos` o `detail`), sin conexión,
 * o un corte antes del mensaje final.
 */
export interface MensajeError {
  readonly tipo: "error";
  readonly motivos: readonly string[];
}

export interface OpcionesNdjson<M extends { tipo: string }> {
  readonly cuerpo: unknown;
  readonly alMensaje: (m: M | MensajeError) => void;
  /** Tipos que cierran la conversación (además de `error`). */
  readonly finales: readonly string[];
  readonly sinConexion: string;
  readonly corte: string;
  readonly llamar?: typeof fetch;
}

export async function pedirNdjson<M extends { tipo: string }>(url: string, o: OpcionesNdjson<M>): Promise<void> {
  const llamar = o.llamar ?? fetch;
  let r: Response;
  try {
    r = await llamar(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(o.cuerpo),
    });
  } catch {
    o.alMensaje({ tipo: "error", motivos: [o.sinConexion] });
    return;
  }
  if (!r.ok || !r.body) {
    const cuerpo = (await r.json().catch(() => null)) as { motivos?: string[]; detail?: string } | null;
    o.alMensaje({
      tipo: "error",
      motivos: cuerpo?.motivos ?? (cuerpo?.detail ? [cuerpo.detail] : [`Error ${r.status}.`]),
    });
    return;
  }
  const lector = r.body.getReader();
  const decodificar = new TextDecoder();
  let resto = "";
  let terminado = false;
  try {
    for (;;) {
      const { value, done } = await lector.read();
      resto += decodificar.decode(value ?? new Uint8Array(), { stream: !done });
      const lineas = resto.split("\n");
      resto = done ? "" : lineas.pop()!;
      for (const linea of lineas) {
        if (!linea.trim()) continue;
        const m = JSON.parse(linea) as M | MensajeError;
        terminado ||= m.tipo === "error" || o.finales.includes(m.tipo);
        o.alMensaje(m);
      }
      if (done) break;
    }
  } catch {
    // Conexión cortada o una línea que no es JSON: se informa abajo como corte.
  }
  if (!terminado) o.alMensaje({ tipo: "error", motivos: [o.corte] });
}
