// ---------------------------------------------------------------------------
// posicionAvatar.test.ts — Pruebas de actividadDeEstado (función pura del avatar activo).
// Se apoyan en la grabación real b5_cifra_inventada y en el reductor: para cada seq
// se reduce la grabación hasta ese evento y se mira qué hace el avatar. La tabla fija
// la posición de cada tipo y comprueba que el tipo coincida, así un cambio del fixture
// se nota con un mensaje claro.
// ---------------------------------------------------------------------------
import { describe, expect, it } from "vitest";
import { cargarGrabacion, listarGrabaciones } from "../lib/grabacion.ts";
import { crearEstadoInicial, reducirTodos } from "../timeline/reducer.ts";
import { actividadDeEstado } from "./posicionAvatar.ts";
import type { AccionAvatar, DestinoAvatar } from "./posicionAvatar.ts";

// Solo se corre si la grabación real existe en contracts/recordings.
const hayGrabacion = listarGrabaciones().includes("b5_cifra_inventada");

// Fila de la tabla: seq de la grabación, tipo esperado y lo que debe hacer el avatar.
type Caso = [number, string, AccionAvatar, DestinoAvatar];

// Un caso por cada tipo de evento que aparece en la grabación de 24 eventos.
const CASOS: Caso[] = [
  [1, "run_iniciada", "procesar", "centro"],
  [2, "fuente_indexada", "procesar", "centro"],
  [3, "brief_emitido", "pensar", "centro"],
  [4, "plantilla_elegida", "pensar", "centro"],
  [5, "texto_propuesto", "escribir", "campo"],
  [8, "colocar_fondo", "pintar", "esquina"],
  [11, "escribir_texto", "escribir", "campo"],
  [14, "verificacion_fidelidad", "revisar", "afirmacion"],
  [16, "hallazgo_abierto", "revisar", "afirmacion"],
  [18, "corregir", "escribir", "campo"],
  [20, "hallazgo_corregido", "revisar", "afirmacion"],
  [21, "aprobacion_solicitada", "procesar", "centro"],
  [22, "editada", "escribir", "campo"],
  [23, "aprobada", "aprobar", "centro"],
  [24, "run_finalizada", "procesar", "centro"],
];

describe.skipIf(!hayGrabacion)("actividadDeEstado con la grabación real b5_cifra_inventada", () => {
  const grabacion = cargarGrabacion("b5_cifra_inventada");

  // Reduce la grabación hasta el seq indicado (inclusive) y devuelve el estado.
  const hasta = (seq: number) => reducirTodos(crearEstadoInicial(), grabacion.eventos.slice(0, seq));

  it("sin eventos aplicados no hay actividad", () => {
    expect(actividadDeEstado(crearEstadoInicial(), "es")).toBeNull();
  });

  it.each(CASOS)("seq %i (%s): acción %s, destino %s", (seq, tipo, accion, destino) => {
    // Guarda: el evento de esa posición debe ser del tipo que dice la tabla.
    expect(grabacion.eventos[seq - 1]?.tipo).toBe(tipo);

    const actividad = actividadDeEstado(hasta(seq), "es");
    expect(actividad).not.toBeNull();
    expect(actividad?.accion).toBe(accion);
    expect(actividad?.destino).toBe(destino);
    // La clave cambia con cada evento y reinicia la animación de la burbuja.
    expect(actividad?.clave).toBe(String(seq));
    // El agente es el que emitió el último evento.
    expect(actividad?.agente).toBe(grabacion.eventos[seq - 1]?.agente);
    // Toda burbuja trae texto.
    expect(actividad?.burbuja.length).toBeGreaterThan(0);
  });

  // Cada colocar_fondo (seq 8, 9 y 10) nombra el slide que pinta (1, 3 y 4).
  it.each([
    [8, 1],
    [9, 3],
    [10, 4],
  ])("seq %i: la burbuja del fondo nombra el slide %i", (seq, slide) => {
    expect(grabacion.eventos[seq - 1]?.tipo).toBe("colocar_fondo");
    expect(actividadDeEstado(hasta(seq), "es")?.burbuja).toBe(`Pintando el fondo del slide ${slide}…`);
  });

  // Las burbujas de revisión llevan el id de la afirmación o del hallazgo, nunca vacío.
  it("verificación, hallazgo abierto y reevaluación incluyen un id en la burbuja", () => {
    // \S+ exige al menos un carácter de id antes de los puntos suspensivos.
    expect(actividadDeEstado(hasta(14), "es")?.burbuja).toMatch(/^Verificando \S+…$/);
    expect(actividadDeEstado(hasta(16), "es")?.burbuja).toMatch(/^Abriendo hallazgo \S+…$/);
    expect(actividadDeEstado(hasta(20), "es")?.burbuja).toMatch(/^Reevaluando \S+…$/);
  });

  it("en portugués la burbuja cambia de idioma, pero no la acción ni el destino", () => {
    const es = actividadDeEstado(hasta(1), "es");
    // IdiomaFase = "es" | "pt-BR": el portugués se pide con "pt-BR".
    const pt = actividadDeEstado(hasta(1), "pt-BR");
    expect(es?.burbuja).toBe("Iniciando la ejecución…");
    expect(pt?.burbuja).toBe("Iniciando a execução…");
    expect(pt?.accion).toBe(es?.accion);
    expect(pt?.destino).toBe(es?.destino);
  });

  it("es pura: el mismo estado da la misma actividad", () => {
    const estado = hasta(12);
    expect(actividadDeEstado(estado, "es")).toEqual(actividadDeEstado(estado, "es"));
  });
});
// PO1-c · El póster lo arma UN Director creativo: su burbuja muestra cada nota real con la herramienta de su rol.
describe("actividadDeEstado en el póster (grabación poster_evento)", () => {
  const eventos = cargarGrabacion("poster_evento").eventos;
  const hasta = (tipo: string, n = 1) => {
    let vistos = 0;
    const corte = eventos.findIndex((e) => e.tipo === tipo && ++vistos === n);
    return reducirTodos(crearEstadoInicial(), eventos.slice(0, corte + 1));
  };

  it("cada nota del Director lleva su especialidad, su gesto y la nota real", () => {
    const primera = actividadDeEstado(hasta("nota_director", 1), "es")!;
    expect(primera).toMatchObject({ agente: "director_creativo", herramienta: "mensaje", accion: "pensar", destino: "centro" });
    expect(primera.burbuja.startsWith("Mensaje: Un solo mensaje")).toBe(true);
    const datos = actividadDeEstado(hasta("nota_director", 3), "pt-BR")!;
    expect(datos).toMatchObject({ herramienta: "datos", accion: "revisar" });
    expect(datos.burbuja.startsWith("Dados: ")).toBe(true);
    expect(datos.burbuja.length).toBeLessThanOrEqual(90);
  });

  it("escribe y compone «el póster», no un slide", () => {
    expect(actividadDeEstado(hasta("texto_propuesto"), "es")).toMatchObject({
      agente: "director_creativo", herramienta: "redaccion", destino: "campo", burbuja: "Escribiendo el póster…",
    });
    expect(actividadDeEstado(hasta("colocar_fondo"), "es")!.burbuja).toBe("Pintando el fondo del póster…");
    expect(actividadDeEstado(hasta("escribir_texto"), "pt-BR")!.burbuja).toBe("Tipografia: compondo o pôster…");
  });
});
