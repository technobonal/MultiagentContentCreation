import { describe, expect, it } from "vitest";
import {
  accionEnMesa,
  conRitmo,
  ROLES_DIRECTOR,
  DIRECTOR_INICIAL,
  pedirGuionDirector,
  reducirDirector,
  rolEnCurso,
  type MensajeDirector,
} from "./director.ts";
import type { Guion } from "@video/guion";

const GUION = { estilo: "poster_plano", escenas: [] } as unknown as Guion;

function respuestaNdjson(trozos: string[], status = 200): Response {
  const cod = new TextEncoder();
  const cuerpo = new ReadableStream<Uint8Array>({
    start(c) {
      trozos.forEach((t) => c.enqueue(cod.encode(t)));
      c.close();
    },
  });
  return new Response(cuerpo, { status });
}

describe("reducirDirector", () => {
  it("enciende los roles en orden y marca el que está en curso", () => {
    let e = reducirDirector(DIRECTOR_INICIAL, { tipo: "inicio", roles: [] });
    expect(rolEnCurso(e)).toBe("retencion");
    e = reducirDirector(e, { tipo: "rol", rol: "retencion", nota: "gancho" });
    expect(rolEnCurso(e)).toBe("guion");
    expect(reducirDirector(e, { tipo: "rol", rol: "retencion", nota: "otra" })).toBe(e); // repetido
    expect(reducirDirector(e, { tipo: "rol", rol: "hacker", nota: "x" })).toBe(e); // desconocido
    e = reducirDirector(e, { tipo: "guion", guion: GUION, modelo: "m1" });
    expect(e.fase).toBe("listo");
    expect(rolEnCurso(e)).toBeNull();
    expect(reducirDirector(e, { tipo: "reiniciar" })).toBe(DIRECTOR_INICIAL);
  });

  it("un error sin motivos igual explica algo", () => {
    const e = reducirDirector(DIRECTOR_INICIAL, { tipo: "error", motivos: [] });
    expect(e.fase).toBe("error");
    expect(e.motivos[0]).toMatch(/Director/);
  });
});

describe("escenas en vivo (VL1)", () => {
  const escena = (texto: string) => ({ tipo: "frase" as const, texto, segundos: 3 });
  it("suma en orden, reemplaza si el reintento la cambia e ignora saltos", () => {
    let e = reducirDirector(DIRECTOR_INICIAL, { tipo: "inicio", roles: [] });
    e = reducirDirector(e, { tipo: "escena", indice: 0, escena: escena("a") });
    e = reducirDirector(e, { tipo: "escena", indice: 2, escena: escena("salto") }); // falta la 1: se ignora
    e = reducirDirector(e, { tipo: "escena", indice: 1, escena: escena("b") });
    e = reducirDirector(e, { tipo: "escena", indice: 0, escena: escena("a2") });
    expect(e.escenas.map((x) => x.texto)).toEqual(["a2", "b"]);
  });
  it("fuera de trabajo no entra nada, y un mensaje desconocido no rompe el estado", () => {
    expect(reducirDirector(DIRECTOR_INICIAL, { tipo: "escena", indice: 0, escena: escena("x") })).toBe(DIRECTOR_INICIAL);
    const raro = { tipo: "nuevo" } as unknown as Parameters<typeof reducirDirector>[1];
    expect(reducirDirector(DIRECTOR_INICIAL, raro)).toBe(DIRECTOR_INICIAL);
  });
});

describe("accionEnMesa (VL2b)", () => {
  it("piensa cada rol con su herramienta y, con los seis anotados, escribe la escena siguiente", () => {
    expect(accionEnMesa(DIRECTOR_INICIAL)).toBeNull();
    let e = reducirDirector(DIRECTOR_INICIAL, { tipo: "inicio", roles: [] });
    expect(accionEnMesa(e)).toEqual({ herramienta: "retencion", gesto: "pensar", texto: "Pensando como retención…" });
    for (const rol of ROLES_DIRECTOR) e = reducirDirector(e, { tipo: "rol", rol, nota: "n" });
    expect(accionEnMesa(e)).toMatchObject({ herramienta: "guion", texto: "Escribiendo la escena 1…" });
    e = reducirDirector(e, { tipo: "escena", indice: 0, escena: { tipo: "portada", texto: "a", segundos: 3 } });
    expect(accionEnMesa(e)?.texto).toBe("Escribiendo la escena 2…");
    expect(accionEnMesa(reducirDirector(e, { tipo: "error", motivos: [] }))).toBeNull();
  });
  it("cerrando (VL2c): festeja con «¡Video listo!» y el guion lo apaga; fuera de trabajo no hace nada", () => {
    let e = reducirDirector(DIRECTOR_INICIAL, { tipo: "inicio", roles: [] });
    e = reducirDirector(e, { tipo: "cerrando" });
    expect(accionEnMesa(e)).toMatchObject({ gesto: "aprobar", texto: "¡Video listo! Ahora, con música" });
    expect(accionEnMesa(e, false)?.texto).toBe("¡Video listo!");
    e = reducirDirector(e, { tipo: "guion", guion: GUION, modelo: "m" });
    expect(e.cerrando).toBe(false);
    expect(accionEnMesa(e)).toBeNull();
    expect(reducirDirector(DIRECTOR_INICIAL, { tipo: "cerrando" })).toBe(DIRECTOR_INICIAL);
  });
});

describe("música del Director (DM1)", () => {
  it("guarda una pista conocida mientras trabaja, la anuncia en la mesa y el guion la confirma", () => {
    let e = reducirDirector(DIRECTOR_INICIAL, { tipo: "inicio", roles: [] });
    for (const rol of ROLES_DIRECTOR) e = reducirDirector(e, { tipo: "rol", rol, nota: "n" });
    expect(reducirDirector(e, { tipo: "musica", pista: "no-existe" })).toBe(e);
    e = reducirDirector(e, { tipo: "musica", pista: "sambarama" });
    expect(accionEnMesa(e)).toMatchObject({ herramienta: "ritmo", texto: "Eligiendo la música: Sambarama" });
    e = reducirDirector(e, { tipo: "guion", guion: { ...GUION, musica: { pista: "funky-pop" } }, modelo: "m" });
    expect(e.musica).toBe("funky-pop");
    expect(reducirDirector(DIRECTOR_INICIAL, { tipo: "musica", pista: "sambarama" })).toBe(DIRECTOR_INICIAL);
  });
  it("conRitmo pausa después de la música para verla imprimirse", async () => {
    const log: string[] = [];
    const entregar = conRitmo((m) => log.push(m.tipo), 10, async (ms) => void log.push(`pausa ${ms}`), 900, 700, 500);
    await entregar({ tipo: "musica", pista: "sambarama" });
    expect(log).toEqual(["musica", "pausa 500"]);
  });
});

describe("conRitmo", () => {
  it("pausa después de cada escena (VL2a) y, con escenas, muestra el cierre antes del guion (VL2c)", async () => {
    const log: string[] = [];
    const entregar = conRitmo((m) => log.push(m.tipo), 10, async (ms) => void log.push(`pausa ${ms}`), 900, 700);
    entregar({ tipo: "escena", indice: 0, escena: { tipo: "frase", texto: "a", segundos: 3 } });
    await entregar({ tipo: "guion", guion: GUION, modelo: "m" });
    expect(log).toEqual(["escena", "pausa 900", "cerrando", "pausa 700", "guion"]);
  });
  it("entrega en orden y pausa solo después de cada rol", async () => {
    const log: string[] = [];
    const entregar = conRitmo(
      (m) => log.push(m.tipo),
      350,
      async (ms) => void log.push(`pausa ${ms}`),
    );
    entregar({ tipo: "inicio", roles: [] });
    entregar({ tipo: "rol", rol: "guion", nota: "n" });
    await entregar({ tipo: "guion", guion: GUION, modelo: "m" });
    expect(log).toEqual(["inicio", "rol", "pausa 350", "guion"]);
  });
});

describe("pedirGuionDirector", () => {
  it("lee líneas partidas entre trozos", async () => {
    const vistos: MensajeDirector[] = [];
    const llamar = async () =>
      respuestaNdjson([
        '{"tipo":"inicio","roles":[]}\n{"tipo":"rol","ro',
        'l":"guion","nota":"orden"}\n',
        '{"tipo":"guion","guion":{"estilo":"poster_plano"},"modelo":"m"}\n',
      ]);
    await pedirGuionDirector("run_1", "poster_plano", (m) => vistos.push(m), llamar as typeof fetch);
    expect(vistos.map((m) => m.tipo)).toEqual(["inicio", "rol", "guion"]);
  });

  it("un rechazo del servidor y un corte terminan en error", async () => {
    const vistos: MensajeDirector[] = [];
    const rechazo = async () => new Response(JSON.stringify({ motivos: ["Solo modo real."] }), { status: 503 });
    await pedirGuionDirector("r", "poster_plano", (m) => vistos.push(m), rechazo as typeof fetch);
    expect(vistos).toEqual([{ tipo: "error", motivos: ["Solo modo real."] }]);

    vistos.length = 0;
    const corte = async () => respuestaNdjson(['{"tipo":"inicio","roles":[]}\n']);
    await pedirGuionDirector("r", "poster_plano", (m) => vistos.push(m), corte as typeof fetch);
    expect(vistos.at(-1)?.tipo).toBe("error");
  });
});
