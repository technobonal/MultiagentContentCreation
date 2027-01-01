// @vitest-environment happy-dom
// «Corregir texto» en una pieza aprobada: el texto nuevo se ve en todos lados y el sello no afirma lo que nadie comprobó.
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Estado } from "../timeline/types.ts";
import { estadoConTextos, leerAjustes } from "./ajustesRun.ts";
import { CorregirTexto } from "./CorregirTexto.tsx";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let raiz: Root | null = null;
let contenedor: HTMLDivElement | null = null;
afterEach(() => {
  act(() => raiz?.unmount());
  contenedor?.remove();
  raiz = contenedor = null;
});

const entrada = (seq: number, slide: number, afirmacion: string) => {
  const e = { seq, slide, afirmacion, clasificacion: "factual", veredicto: "respaldada", cita: { fragmento: "x" }, motivo: "m" };
  return { actual: e, historial: [e] };
};
const estado = {
  lienzo: { textos: { 1: { titulo: "Vive cerca" }, 3: { titulo: "Todo a mano", cuerpo: "A 15 minutos desde el distrito." } } },
  ledger: { a1: entrada(1, 1, "Vive cerca"), a2: entrada(2, 3, "A 15 minutos desde el distrito") },
  final: { estado_final: "aprobada", sello: { afirmaciones_respaldadas: 2, afirmaciones_totales: 2 } },
} as unknown as Estado;
const NUEVO = { slide: 3, campo: "cuerpo", texto: "A 15 minutos del Mall." };

describe("estadoConTextos", () => {
  it("pone el texto nuevo y la frase cambiada deja de contar como respaldada", () => {
    const e = estadoConTextos(estado, { textos: [NUEVO] });
    expect(e.lienzo.textos[3]).toEqual({ titulo: "Todo a mano", cuerpo: NUEVO.texto });
    expect(e.final?.sello).toEqual({ afirmaciones_respaldadas: 1, afirmaciones_totales: 2 });
    expect(e.corregidos).toEqual([3]);
    expect(estado.lienzo.textos[3]?.cuerpo).toContain("distrito"); // lo aprobado no se toca
  });

  it("si la frase comprobada sigue en el slide, sigue contando; sin correcciones es el mismo objeto", () => {
    const e = estadoConTextos(estado, { textos: [{ slide: 3, campo: "titulo", texto: "Todo cerca" }] });
    expect(e.final?.sello.afirmaciones_respaldadas).toBe(2);
    expect(estadoConTextos(estado, { textos: [] })).toBe(estado);
    expect(estadoConTextos(estado, null)).toBe(estado);
  });
});

it("la descarga no sigue si no pudo leer las correcciones", async () => {
  await expect(leerAjustes("r", (async () => ({ ok: false, status: 503 })) as never)).rejects.toThrow("503");
});

describe("CorregirTexto", () => {
  async function montar(onGuardar: (t: unknown) => Promise<string | null>, corregidos: (typeof NUEVO)[] = []) {
    contenedor = document.createElement("div");
    document.body.append(contenedor);
    raiz = createRoot(contenedor);
    await act(async () =>
      raiz!.render(<CorregirTexto aprobado={estado} corregidos={corregidos} slide={3} onVerSlide={() => {}} onGuardar={onGuardar} />));
  }
  const boton = (texto: string) =>
    [...contenedor!.querySelectorAll("button")].find((b) => b.textContent?.includes(texto)) as HTMLButtonElement;
  const escribir = (i: number, texto: string) =>
    act(async () => {
      const t = contenedor!.querySelectorAll("textarea")[i]!;
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(t), "value")!.set!.call(t, texto);
      t.dispatchEvent(new Event("input", { bubbles: true }));
    });

  it("manda solo lo que cambió y avisa que quedó", async () => {
    const guardar = vi.fn(async () => null);
    await montar(guardar);
    expect(boton("Guardar").disabled).toBe(true);
    await escribir(1, ` ${NUEVO.texto} `);
    await act(async () => boton("Guardar").click());
    expect(guardar).toHaveBeenCalledWith([NUEVO]);
    expect(contenedor!.textContent).toContain("ya tienen el texto nuevo");
  });

  it("si el servidor no lo acepta, muestra el motivo y conserva lo escrito", async () => {
    await montar(async () => "Es muy largo.");
    await escribir(0, "Un título larguísimo");
    await act(async () => boton("Guardar").click());
    expect(contenedor!.querySelector('[role="alert"]')?.textContent).toBe("Es muy largo.");
    expect(contenedor!.querySelectorAll("textarea")[0]!.value).toBe("Un título larguísimo");
  });

  it("con el Reel a la vista muestra solo sus frases, juntas y con el nombre de la escena", async () => {
    contenedor = document.body.appendChild(document.createElement("div"));
    raiz = createRoot(contenedor);
    const delReel = { pieza: "carrusel" as const, campos: [{ slide: 1, campo: "titulo", nombre: "1 · Portada" }, { slide: 3, campo: "cuerpo", nombre: "2 · Dato" }] };
    await act(async () =>
      raiz!.render(<CorregirTexto aprobado={estado} corregidos={[]} slide={null} onVerSlide={() => {}} onGuardar={async () => null} delReel={delReel} />));
    expect([...contenedor.querySelectorAll("label")].map((l) => l.textContent)).toEqual(["1 · PortadaVive cerca", "2 · DatoA 15 minutos desde el distrito."]);
    expect(contenedor.querySelector(".segmentos")).toBeNull();
    expect(contenedor.textContent).toContain("también cambia en tu carrusel");
    // RV8: con «Reel» solo no hay otra pieza que nombrar.
    await act(async () =>
      raiz!.render(<CorregirTexto aprobado={estado} corregidos={[]} slide={null} onVerSlide={() => {}} onGuardar={async () => null} delReel={{ ...delReel, pieza: null }} />));
    expect(contenedor.textContent).toContain("el Reel queda con ella.");
    expect(contenedor.textContent).not.toContain("también cambia");
  });

  it("se puede volver al texto original, y un texto vacío no se guarda", async () => {
    const guardar = vi.fn(async () => null);
    await montar(guardar, [NUEVO]);
    await act(async () => boton("Volver al texto original").click());
    await act(async () => boton("Guardar").click());
    expect(guardar).toHaveBeenCalledWith([{ ...NUEVO, texto: "A 15 minutos desde el distrito." }]);
    await escribir(0, "  ");
    expect(boton("Guardar").disabled).toBe(true);
  });
});
